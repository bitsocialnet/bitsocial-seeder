import config from '../config.ts'
import {getTimeAgo} from './utils.ts'
import {getCommunityContentPins, getCommunityPubsubTopicRoutingPins} from './community-cids.ts'
import {db} from './db.ts'
import {isAlreadyPinnedError} from './kubo-errors.ts'
import {communityTags, errorMessage, log} from './log.ts'

// This module holds the parts of community seeding that only touch the SQLite
// database and a plain community object: pin reconciliation, the durable work
// queues, and the queue workers (with the kubo handle injected). The network
// orchestration (pkc subscriptions, pubsub joins) lives in seed-communities.ts,
// which imports bitsocial.ts and therefore connects to the daemon on import.

const textEncoder = new TextEncoder()

// Lines about one community carry its publicKey and/or name as tags, and lines about one
// block of it the cid as well. A queued job only has the community's key and address.
const communityLog = (community: any, communityKey?: string) =>
  log.communities.child({tags: communityTags(community.publicKey, community.name, community.address, communityKey)})
const cidLog = (cid: unknown, ...communityIdentifiers: unknown[]) =>
  log.communities.child({tags: {...communityTags(...communityIdentifiers), cid: cid ? String(cid) : undefined}})

// Durable work queues. Pin operations and pubsub routing provides used to be
// p-queue instances kept entirely in memory; honker stores them as rows in the
// shared SQLite database so they survive restarts and can be retried.
export const pinOpQueue = db.queue('pin-op', {maxAttempts: 3, visibilityTimeoutS: 600})
export const pubsubRoutingQueue = db.queue('pubsub-routing-provide', {maxAttempts: 3, visibilityTimeoutS: 600})

// Honker allocates increasing live job IDs. An older writer running during a rollback
// can enqueue work without a marker. Adopt only jobs newer than our last known ID,
// so a delayed retry cannot come back after its replacement has already finished.
const adoptPinJobs = () => {
  const tx = db.transaction()
  try {
    tx.execute(`INSERT INTO pending_pin_jobs (community_key, cid, job_id)
    SELECT json_extract(payload, '$.communityKey'), json_extract(payload, '$.cid'), MAX(id)
    FROM _honker_live WHERE queue IN ('pin-op', 'pubsub-routing-provide')
      AND id > COALESCE((SELECT CAST(value AS INTEGER) FROM seeder_metadata WHERE key = 'pin-jobs-adopted'), 0)
    GROUP BY 1, 2
    ON CONFLICT(community_key, cid) DO UPDATE SET job_id = excluded.job_id
    WHERE excluded.job_id > pending_pin_jobs.job_id`, [])
    tx.execute(`INSERT OR REPLACE INTO seeder_metadata (key, value)
      VALUES ('pin-jobs-adopted', COALESCE((SELECT seq FROM sqlite_sequence WHERE name = '_honker_live'), 0))`, [])
    tx.commit()
  }
  catch (error) {
    tx.rollback()
    throw error
  }
}
adoptPinJobs()

// Keep the latest job id alongside the desired state, even for removes (where
// there is no community_pins row). A final claim can expire without running
// any worker cleanup. An older attempt must never clear a newer request.
const enqueuePinJob = (tx: any, queue: typeof pinOpQueue, payload: any) => {
  const id = queue.enqueueTx(tx, payload)
  tx.execute("UPDATE seeder_metadata SET value = ? WHERE key = 'pin-jobs-adopted'", [String(id)])
  tx.execute(
    `INSERT INTO pending_pin_jobs (community_key, cid, job_id) VALUES (?, ?, ?)
     ON CONFLICT(community_key, cid) DO UPDATE SET job_id = excluded.job_id`,
    [payload.communityKey, payload.cid, id]
  )
}

// An expired final claim moves straight to Honker's dead table on the next
// claim. The first update after restart may already have run by then.
const retryAbandoned = (tx: any, communityKey?: string) => {
  const dead = tx.query(
    `SELECT d.queue, d.payload FROM pending_pin_jobs p JOIN _honker_dead d ON d.id = p.job_id
     WHERE ${communityKey ? 'p.community_key = ?' : "d.last_error = 'max attempts exceeded'"}`,
    communityKey ? [communityKey] : []
  )
  for (const {queue, payload} of dead) {
    const job = JSON.parse(payload)
    enqueuePinJob(tx, queue === pinOpQueue.name ? pinOpQueue : pubsubRoutingQueue, job)
    cidLog(job.cid, job.communityKey, job.communityAddress)(`queued abandoned ${queue} job again`)
  }
  return dead.length
}

// The existing subscription tick also repairs expired claims when there
// are no more updates. Ordinary failures wait for a new community update.
export const retryExpiredPinJobs = () => {
  const tx = db.transaction()
  try {
    retryAbandoned(tx)
    tx.commit()
  }
  catch (error) {
    tx.rollback()
    throw error
  }
}

// Shared throttle-and-enqueue for pubsub routing provides.
// Returns true if the provide was enqueued (and the throttle row updated),
// Existing owners respect the 6h throttle unless restoring a legacy pin.
// The caller is responsible for owning the transaction so the enqueue + the
// throttle write commit atomically with whatever other table work it's doing.
export const enqueueRoutingProvideIfStale = (tx: any, communityKey: string, communityAddress: string, pin: any, now: number, restore = false) => {
  const {cid, name, pubsubTopic} = pin
  // The periodic provide tick can see an IPNS routing CID before the first update.
  const newOwner = tx.execute(
    'INSERT OR IGNORE INTO community_pins (community_key, cid, name, pinned_at) VALUES (?, ?, ?, ?)',
    [communityKey, cid, name ?? null, now]
  )
  const throttleRow = tx.query(
    'SELECT last_queued_at FROM pubsub_routing_provides WHERE community_key = ? AND cid = ?',
    [communityKey, cid]
  )[0]
  const lastQueuedAtMs = (throttleRow?.last_queued_at || 0) * 1000
  if (!restore && !newOwner && Date.now() - lastQueuedAtMs < config.seeding.pubsubRoutingProvideIntervalMs) {
    return false
  }
  enqueuePinJob(tx, pubsubRoutingQueue, {communityKey, cid, name, pubsubTopic, communityAddress})
  tx.execute(
    `INSERT INTO pubsub_routing_provides (community_key, cid, last_queued_at)
     VALUES (?, ?, ?)
     ON CONFLICT(community_key, cid) DO UPDATE SET last_queued_at = excluded.last_queued_at`,
    [communityKey, cid, now]
  )
  cidLog(cid, communityKey, communityAddress)(`queueing pubsub routing provide (${name})`)
  return true
}

// --- atomic update of pin tracking + queue enqueue ---
//
// For each community update we compute the new desired pin set and reconcile
// it against the durable `community_pins` table inside a single transaction
// that also enqueues the corresponding pin-op / pubsub-routing-provide jobs.
// honker's enqueueTx commits the queue row in the same SQLite transaction as
// our table mutation, so a crash mid-handler either lands both the bookkeeping
// row and the queued job or neither — no orphaned pins or lost work.
export const handleCommunityUpdate = (community: any, communityKey: string) => {
  const {pins: contentPins, pageCidCount, postUpdatesCount} = getCommunityContentPins(community)
  const pubsubRoutingPins = getCommunityPubsubTopicRoutingPins(community)
  const firstPagePostCount = (Object.values(community.posts?.pages || {})[0] as any)?.comments?.length
  const communityLogger = communityLog(community, communityKey)
  communityLogger(`updated ${getTimeAgo(community.updatedAt)}, page cids: ${pageCidCount}, post updates cids: ${postUpdatesCount}, pubsub routing cids: ${pubsubRoutingPins.length}, first page posts: ${firstPagePostCount}`)

  const allNewCids = new Set([...contentPins.map(p => p.cid), ...pubsubRoutingPins.map(p => p.cid)])
  const now = Math.floor(Date.now() / 1000)

  let addedContent = 0
  let removed = 0
  let queuedRouting = 0
  let retried = 0

  const tx = db.transaction()
  try {
    const currentRows = tx.query('SELECT cid FROM community_pins WHERE community_key = ?', [communityKey])
    const currentSet = new Set(currentRows.map(row => row.cid))
    // A retained pre-upgrade row is not proof that Kubo still has the pin.
    // Refresh once, preserving any live claims adopted during the upgrade.
    const restore = tx.execute('DELETE FROM seeder_metadata WHERE key = ?', ['restore-pins:' + communityKey])
    const pending = restore
      ? new Set(tx.query('SELECT cid FROM pending_pin_jobs WHERE community_key = ?', [communityKey]).map(row => row.cid))
      : undefined
    const needsRestore = (cid: string) => pending !== undefined && !pending.has(cid)

    // Stale pins: anything we track for this community that isn't in the new desired set.
    for (const {cid} of currentRows) {
      if (allNewCids.has(cid)) {
        continue
      }
      enqueuePinJob(tx, pinOpQueue, {op: 'remove', communityKey, cid, communityAddress: community.address})
      tx.execute('DELETE FROM community_pins WHERE community_key = ? AND cid = ?', [communityKey, cid])
      tx.execute('DELETE FROM pubsub_routing_provides WHERE community_key = ? AND cid = ?', [communityKey, cid])
      removed++
    }

    // Queue new content and any retained CIDs that need a one-time refresh.
    for (const {cid, name} of contentPins) {
      if (currentSet.has(cid) && !needsRestore(cid)) {
        continue
      }
      enqueuePinJob(tx, pinOpQueue, {op: 'add', communityKey, cid, name, communityAddress: community.address})
      tx.execute(
        `INSERT INTO community_pins (community_key, cid, name, pinned_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(community_key, cid) DO NOTHING`,
        [communityKey, cid, name ?? null, now]
      )
      addedContent++
    }

    // Pubsub routing cids: throttled re-provides (default every 6h per cid).
    // The cid is also tracked in community_pins so the staleness sweep above
    // unpins it later if the community drops the pubsub topic.
    for (const pin of pubsubRoutingPins) {
      if (enqueueRoutingProvideIfStale(tx, communityKey, community.address, pin, now, needsRestore(pin.cid))) {
        queuedRouting++
      }
    }

    // Replacements above supersede older jobs before we look for failures.
    retried = retryAbandoned(tx, communityKey)
    tx.commit()
  }
  catch (error) {
    tx.rollback()
    throw error
  }

  if (removed > 0) {
    communityLogger(`queued ${removed} stale unpins`)
  }
  if (addedContent === 0 && removed === 0 && queuedRouting === 0 && retried === 0) {
    communityLogger('pins unchanged')
  }
}

// --- workers ---
//
// Each worker is a long-running async loop that claims one job at a time from
// its honker queue. honker's claim() wakes within ~1ms of any commit to the
// database, so enqueue → claim latency is bounded by SQLite commit time, not
// by a polling interval.

export const runOneWorker = async (queue: any, workerId: string, signal: AbortSignal, processJob: (job: any, signal: AbortSignal) => Promise<void>) => {
  for await (const job of queue.claim(workerId, {signal})) {
    // Recursive pins can outlive the initial lease. Renew only current work.
    // Otherwise a hung add and the remove waiting behind it can occupy both
    // workers indefinitely, even when there are other CIDs ready to pin.
    const lease = new AbortController()
    const request = AbortSignal.any([signal, lease.signal])
    let superseded = false
    const heartbeat = setInterval(() => {
      if (request.aborted) return
      try {
        superseded = !isCurrent(job)
        if (superseded || !job.heartbeat(queue.visibilityTimeoutS)) lease.abort()
      }
      catch (error) {
        lease.abort(error)
      }
    }, queue.visibilityTimeoutS * 1000 / 3)
    heartbeat.unref()
    try {
      request.throwIfAborted()
      await processJob(job, request)
      job.ack()
    }
    catch (error: any) {
      if (superseded) {
        job.ack()
        continue
      }
      // Leave interrupted claims for Honker to reclaim, including on restart.
      if (request.aborted && error === request.reason) continue
      const jobLog = cidLog(job.payload?.cid, job.payload?.communityKey, job.payload?.communityAddress)
      jobLog.error(`${workerId} job ${job.id} error: ${errorMessage(error)}`)
      try {
        job.retry(60, String(error?.message || error))
      }
      catch (retryError: any) {
        jobLog.error(`${workerId} job ${job.id} retry failed: ${errorMessage(retryError)}`)
      }
    }
    finally {
      clearInterval(heartbeat)
    }
  }
}

// Kubo has one explicit pin per CID, shared by all owners and both queues.
// Serialize only the mutation, then re-read ownership inside the critical
// section. A delayed retry or a reclaimed job can arrive in either order.
const pinMutations = new Map<string, Promise<void>>()
const mutatePin = async (cid: string, mutate: () => Promise<void>) => {
  const previous = pinMutations.get(cid)
  const next = (previous || Promise.resolve()).then(mutate, mutate)
  pinMutations.set(cid, next)
  try {
    await next
  }
  finally {
    if (pinMutations.get(cid) === next) pinMutations.delete(cid)
  }
}

const ownsPin = (communityKey: string, cid: string) =>
  db.query('SELECT 1 FROM community_pins WHERE community_key = ? AND cid = ?', [communityKey, cid]).length > 0

const isCurrent = (job: any) => !job.id ||
  db.query('SELECT 1 FROM pending_pin_jobs WHERE job_id = ?', [job.id]).length > 0

type PinHandler = (job: any, options: {signal?: AbortSignal}) => Promise<void>

const processPinJob = (process: PinHandler) => async (job: any, signal?: AbortSignal) => {
  if (!isCurrent(job)) return
  await process(job, signal ? {signal} : {})
  // The effect has completed. A crash before ack can redeliver the job,
  // but it no longer owns the marker and cannot repeat the mutation.
  if (job.id) db.query('DELETE FROM pending_pin_jobs WHERE job_id = ?', [job.id])
}

export const makeProcessPinOp = (kubo: any) => processPinJob((job, options) => mutatePin(job.payload.cid, async () => {
  options.signal?.throwIfAborted()
  if (!isCurrent(job)) return
  const {op, cid, name, communityAddress, communityKey} = job.payload
  const pinLog = cidLog(cid, communityKey, communityAddress)
  const before = Date.now()
  if (op === 'add') {
    if (communityKey && !ownsPin(communityKey, cid)) return
    pinLog(`pin add (${name || ''})`)
    await kubo.pin.add(cid, {recursive: true, ...options})
    pinLog(`pinned in ${(Date.now() - before) / 1000}s`)
  }
  else if (op === 'remove') {
    if (db.query('SELECT 1 FROM community_pins WHERE cid = ? LIMIT 1', [cid]).length) return
    pinLog('pin rm')
    try {
      // A second worker can be waiting on this CID. Bound local removes while
      // allowing recursive adds to keep fetching blocks for as long as needed.
      const deadline = AbortSignal.timeout(30_000)
      const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
      await kubo.pin.rm(cid, {recursive: true, signal})
    }
    catch (error) {
      // A crash can lose the ack after Kubo already removed the pin.
      if (!/not pinned or pinned indirectly$/.test(errorMessage(error))) throw error
    }
  }
  else {
    throw Error(`unknown pin-op '${op}'`)
  }
}))

export const makeProcessPubsubRoutingProvide = (kubo: any) => processPinJob(async (job, options) => {
  const {cid, pubsubTopic, name, communityAddress, communityKey} = job.payload
  const before = Date.now()
  const provideLog = cidLog(cid, communityKey, communityAddress)
  provideLog(`pubsub-routing-provide (${name || ''})`)
  try {
    const blockCid = await kubo.block.put(textEncoder.encode(`floodsub:${pubsubTopic}`), {
      format: 'raw',
      mhtype: 'sha2-256',
      version: 1,
      ...options
    })
    if (blockCid.toString() !== cid) {
      throw Error(`pubsub routing CID mismatch for ${pubsubTopic}: expected ${cid}, got ${blockCid}`)
    }
    await mutatePin(cid, async () => {
      options.signal?.throwIfAborted()
      if (!isCurrent(job) || !ownsPin(communityKey, cid)) return
      try {
        await kubo.pin.add(blockCid, {recursive: false, ...options})
      }
      catch (error) {
        if (!isAlreadyPinnedError(error)) throw error
        provideLog('pubsub routing cid already pinned; continuing to provide')
      }
    })
    if (!isCurrent(job) || !ownsPin(communityKey, cid)) return
    for await (const event of kubo.routing.provide(blockCid, {recursive: false, ...options})) {
      if (event?.name) {
        provideLog(`provide event: ${event.name}`)
      }
    }
    if (!isCurrent(job)) return
    // Worker succeeded — refresh the throttle row so the 6h clock starts now.
    db.query(
      'UPDATE pubsub_routing_provides SET last_queued_at = ? WHERE community_key = ? AND cid = ?',
      [Math.floor(Date.now() / 1000), communityKey, cid]
    )
    provideLog(`provided (${name || ''}) in ${(Date.now() - before) / 1000}s`)
  }
  catch (error) {
    if (!isCurrent(job)) return
    db.query(
      'UPDATE pubsub_routing_provides SET last_queued_at = 0 WHERE community_key = ? AND cid = ?',
      [communityKey, cid]
    )
    throw error
  }
})
