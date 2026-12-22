import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'seeder-pin-reconciliation-'))
process.env.SEEDER_DB_PATH = path.join(tmpDir, 'seeder.db')
const {db} = await import('../lib/db.ts')

// An upgrade starts with existing jobs, including one on its final lease.
const legacy = db.queue('pin-op', {maxAttempts: 3, visibilityTimeoutS: 600})
db.query("INSERT INTO community_pins VALUES ('test', 'page', 'page hot', 0)")
legacy.enqueue({op: 'add', communityKey: 'test', cid: 'page', communityAddress: 'test.bso'})
for (let i = 1; i < 3; i++) legacy.claimOne('previous')!.retry(0)
const interrupted = legacy.claimOne('previous')!
db.query("INSERT INTO community_pins VALUES ('another', 'shared', 'page hot', 0)")
legacy.enqueue({op: 'remove', communityKey: 'old', cid: 'shared', communityAddress: 'old.bso'})
const {
  handleCommunityUpdate, retryExpiredPinJobs, runOneWorker, makeProcessPinOp, makeProcessPubsubRoutingProvide, pinOpQueue, pubsubRoutingQueue
} = await import('../lib/seed-communities-core.ts')

test.after(() => {
  db.close()
  fs.rmSync(tmpDir, {recursive: true, force: true})
})

const deferred = <T = void>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return {promise, resolve}
}

const pins = new Set<string>()
const kubo = {
  pin: {
    add: async (cid: string) => { pins.add(cid) },
    rm: async (cid: string) => {
      if (!pins.delete(cid)) throw Error('not pinned or pinned indirectly')
    }
  },
  block: {put: async () => 'routing'},
  routing: {provide: async function* () {}}
}

const update = (wanted: boolean) => handleCommunityUpdate({
  address: 'test.bso', posts: {pageCids: wanted ? {hot: 'page'} : {}}
}, 'test')
const topic = (key: string, wanted: boolean) => handleCommunityUpdate({
  address: key, ...(wanted && {pubsubTopic: 'shared', pubsubTopicRoutingCid: 'routing'})
}, key)
const claim = (worker = 'one', queue = pinOpQueue) => {
  const job = queue.claimOne(worker)
  assert.ok(job, 'expected a queued ' + queue.name)
  return job
}
const run = async (job: ReturnType<typeof claim>, client = kubo) => {
  const processJob = job.queue === 'pin-op' ? makeProcessPinOp(client) : makeProcessPubsubRoutingProvide(client)
  await processJob(job)
  assert.ok(job.ack())
}
const retryNow = () => db.query("UPDATE _honker_live SET run_at = 0 WHERE state = 'pending'")

test.afterEach(() => {
  pins.clear()
  db.query('DELETE FROM community_pins')
  db.query('DELETE FROM pubsub_routing_provides')
  db.query('DELETE FROM _honker_live')
})

test('upgrade adopts live jobs and repairs a final lease expiring after the initial update', async () => {
  assert.equal(interrupted.attempts, 3)
  update(true)
  pins.add('shared')
  await run(claim())
  assert.ok(pins.has('shared'), 'a legacy remove must respect another owner')
  db.query('UPDATE _honker_live SET claim_expires_at = 0 WHERE id = ?', [interrupted.id])
  assert.equal(pinOpQueue.claimOne('new'), null)
  retryExpiredPinJobs()
  retryExpiredPinJobs()
  await run(claim())
  assert.ok(pins.has('page'))
  assert.equal(pinOpQueue.claimOne('extra'), null)
})

test('an exhausted add retries on a new update without deleting the desired row', async () => {
  update(true)
  for (let i = 1; i <= pinOpQueue.maxAttempts; i++) {
    const job = claim()
    assert.equal(job.attempts, i)
    await assert.rejects(makeProcessPinOp({pin: {add: async () => { throw Error('offline') }}})(job), /offline/)
    assert.ok(job.retry(0, 'offline'))
  }
  retryExpiredPinJobs()
  assert.equal(pinOpQueue.claimOne('extra'), null)
  update(true)
  await run(claim())
  assert.ok(pins.has('page'))
})

test('a delayed remove must not unpin a page added back before the retry', async () => {
  update(true)
  await run(claim())
  update(false)
  const remove = claim()
  assert.ok(remove.retry(60, 'Kubo unavailable'))
  update(true)
  await run(claim())
  retryNow()
  await run(claim())
  assert.ok(pins.has('page'))
})

test('a delayed add must not resurrect a dropped page, including after a lost add response', async () => {
  update(true)
  const add = claim()
  pins.add('page')
  assert.ok(add.retry(60, 'lost reply'))
  update(false)
  await run(claim())
  retryNow()
  await run(claim())
  assert.ok(!pins.has('page'))
})

test('two workers cannot finish an earlier remove after a re-add of the same CID', async () => {
  update(true)
  await run(claim())
  update(false)
  const entered = deferred()
  const release = deferred()
  const removing = run(claim(), {...kubo, pin: {...kubo.pin, rm: async cid => {
    entered.resolve()
    await release.promise
    await kubo.pin.rm(cid)
  }}})
  await entered.promise
  update(true)
  const adding = run(claim('two'))
  release.resolve()
  await Promise.all([removing, adding])
  assert.ok(pins.has('page'))
})

for (const op of ['add', 'remove']) {
  for (const applied of [false, true]) {
    test('an expired final ' + op + ' claim recovers ' + (applied ? 'after' : 'before') + ' the Kubo effect', async () => {
      update(true)
      if (op === 'remove') {
        await run(claim())
        update(false)
      }
      for (let i = 1; i < pinOpQueue.maxAttempts; i++) {
        assert.ok(claim().retry(60, 'Kubo unavailable'))
        retryNow()
      }
      const last = claim()
      assert.equal(last.attempts, 3)
      if (applied) await kubo.pin[op === 'add' ? 'add' : 'rm']('page')
      // The process died without ack/retry. Honker dead-letters on the next claim.
      db.query('UPDATE _honker_live SET claim_expires_at = 0 WHERE id = ?', [last.id])
      assert.equal(pinOpQueue.claimOne('two'), null)
      assert.equal(db.query('SELECT id FROM _honker_dead WHERE id = ?', [last.id]).length, 1)
      update(op === 'add')
      update(op === 'add')
      await run(claim('two'))
      assert.equal(pins.has('page'), op === 'add')
      update(op === 'add')
      assert.equal(pinOpQueue.claimOne('two'), null)
    })
  }
}

test('dropping a shared routing CID only unpins it for the last owner', async () => {
  topic('alice', true)
  topic('bob', true)
  await run(claim('a', pubsubRoutingQueue))
  await run(claim('b', pubsubRoutingQueue))
  topic('alice', false)
  const remove = pinOpQueue.claimOne('one')
  if (remove) await run(remove)
  assert.ok(pins.has('routing'))
  topic('bob', false)
  await run(claim())
  assert.ok(!pins.has('routing'))
})

test('returning to a topic within the provide interval restores its direct pin', async () => {
  topic('alice', true)
  await run(claim('a', pubsubRoutingQueue))
  topic('alice', false)
  await run(claim())
  topic('alice', true)
  await run(claim('a', pubsubRoutingQueue))
  assert.ok(pins.has('routing'))
})

test('a re-provide whose block put finishes after removal cannot leave an orphan pin', async () => {
  topic('alice', true)
  await run(claim('a', pubsubRoutingQueue))
  db.query('UPDATE pubsub_routing_provides SET last_queued_at = 0')
  topic('alice', true)
  const entered = deferred()
  const release = deferred<string>()
  const providing = run(claim('a', pubsubRoutingQueue), {...kubo, block: {put: () => {
    entered.resolve()
    return release.promise
  }}})
  await entered.promise
  topic('alice', false)
  const removing = run(claim())
  release.resolve('routing')
  await Promise.all([providing, removing])
  assert.ok(!pins.has('routing'))
  assert.equal(db.query('SELECT * FROM pubsub_routing_provides').length, 0)
})

for (const oldSucceeds of [true, false]) {
  test('a late provide ' + (oldSucceeds ? 'success' : 'failure') + ' cannot change the new topic throttle', async () => {
    const entered = deferred()
    const release = deferred()
    let calls = 0
    const provide = makeProcessPubsubRoutingProvide({...kubo, routing: {async *provide() {
      const attempt = ++calls
      if (attempt === 1) {
        entered.resolve()
        await release.promise
      }
      if (attempt === (oldSucceeds ? 2 : 1)) throw Error('provide failed')
    }}})
    const processNext = async (worker: string) => {
      const job = claim(worker, pubsubRoutingQueue)
      try {
        await provide(job)
        assert.ok(job.ack())
      }
      catch (error) {
        assert.match(String(error), /provide failed/)
        assert.ok(job.retry(60, String(error)))
      }
    }
    topic('alice', true)
    const old = processNext('old')
    await entered.promise
    topic('alice', false)
    await run(claim())
    topic('alice', true)
    await processNext('new')
    release.resolve()
    await old
    topic('alice', true)
    if (oldSucceeds) await processNext('next')
    assert.equal(pubsubRoutingQueue.claimOne('extra'), null)
    assert.equal(calls, oldSucceeds ? 3 : 2)
    assert.ok(pins.has('routing'))
  })
}

test('stopping a worker cancels an in-flight Kubo request and leaves its job recoverable', async () => {
  update(true)
  const stop = new AbortController()
  const entered = deferred<AbortSignal | undefined>()
  const release = deferred()
  const processJob = makeProcessPinOp({pin: {add: async (_: string, {signal}: {signal?: AbortSignal}) => {
    entered.resolve(signal)
    await release.promise
    signal?.throwIfAborted()
  }}})
  const worker = runOneWorker(pinOpQueue, 'stopping', stop.signal, processJob)
  const signal = await entered.promise
  stop.abort()
  release.resolve()
  await worker
  assert.ok(signal?.aborted)
  db.query("UPDATE _honker_live SET claim_expires_at = 0, run_at = 0 WHERE queue = 'pin-op'")
  await run(claim('replacement'))
  assert.ok(pins.has('page'))
})

test('a stalled remove releases both pin workers and retries without unpinning a new owner', async t => {
  update(true)
  await run(claim())
  update(false)
  const deadline = new AbortController()
  const timeout = t.mock.method(AbortSignal, 'timeout', () => deadline.signal)
  const stop = new AbortController()
  const entered = deferred()
  const processJob = makeProcessPinOp({pin: {
    add: kubo.pin.add,
    rm: async (_: string, {signal}: {signal: AbortSignal}) => {
      entered.resolve()
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}))
    }
  }})
  const workers = [runOneWorker(pinOpQueue, 'remove', stop.signal, processJob)]
  await entered.promise
  handleCommunityUpdate({address: 'other', updateCid: 'page'}, 'other')
  handleCommunityUpdate({address: 'third', updateCid: 'unrelated'}, 'third')
  workers.push(runOneWorker(pinOpQueue, 'add', stop.signal, processJob))
  await new Promise(resolve => setImmediate(resolve))
  assert.ok(!pins.has('unrelated'))
  deadline.abort()
  await new Promise(resolve => setImmediate(resolve))
  stop.abort()
  await Promise.all(workers)
  assert.ok(pins.has('unrelated'))
  assert.equal(timeout.mock.callCount(), 1, 'only the remove needs a deadline')
  retryNow()
  await run(claim())
  assert.ok(pins.has('page'))
})

test('a slow pin keeps its claim beyond the initial lease and stops renewing after ack', async t => {
  t.mock.timers.enable({apis: ['setInterval']})
  update(true)
  const stop = new AbortController()
  const entered = deferred<AbortSignal>()
  const release = deferred()
  const processJob = makeProcessPinOp({pin: {add: async (cid: string, {signal}: {signal: AbortSignal}) => {
    entered.resolve(signal)
    await release.promise
    signal.throwIfAborted()
    pins.add(cid)
  }}})
  const worker = runOneWorker(pinOpQueue, 'slow', stop.signal, processJob)
  const request = await entered.promise
  // Honker uses the SQLite clock. Age its deadline by the same amount as
  // the mocked JS clock four times, past the original 600-second lease.
  for (let i = 0; i < 4; i++) {
    db.query("UPDATE _honker_live SET claim_expires_at = claim_expires_at - 200 WHERE queue = 'pin-op'")
    t.mock.timers.tick(200_000)
  }
  const duplicate = pinOpQueue.claimOne('second')
  release.resolve()
  await new Promise(resolve => setImmediate(resolve))
  t.mock.timers.tick(600_000)
  const aborted = request.aborted
  stop.abort()
  await worker
  assert.equal(duplicate, null)
  assert.equal(aborted, false)
  assert.ok(pins.has('page'))
  assert.equal(db.query("SELECT id FROM _honker_live WHERE queue = 'pin-op'").length, 0)
})

test('losing the lease cancels the old request and leaves the new claim intact', async t => {
  t.mock.timers.enable({apis: ['setInterval']})
  update(true)
  const stop = new AbortController()
  const entered = deferred<AbortSignal>()
  const release = deferred()
  const processJob = makeProcessPinOp({pin: {add: async (cid: string, {signal}: {signal: AbortSignal}) => {
    entered.resolve(signal)
    await release.promise
    signal.throwIfAborted()
    pins.add(cid)
  }}})
  const worker = runOneWorker(pinOpQueue, 'paused', stop.signal, processJob)
  const request = await entered.promise
  db.query("UPDATE _honker_live SET claim_expires_at = 0 WHERE queue = 'pin-op'")
  const replacement = claim('replacement')
  t.mock.timers.tick(200_000)
  const aborted = request.aborted
  stop.abort()
  release.resolve()
  await worker
  assert.ok(aborted)
  assert.ok(!pins.has('page'))
  await run(replacement)
  assert.ok(pins.has('page'))
})

for (const concurrency of [1, 2]) {
  test(`a superseded stalled pin releases the queue with ${concurrency} worker(s)`, async t => {
    t.mock.timers.enable({apis: ['setInterval']})
    update(true)
    const stop = new AbortController()
    const entered = deferred<AbortSignal>()
    const mutations: string[] = []
    const processJob = makeProcessPinOp({pin: {
      add: async (cid: string, {signal}: {signal: AbortSignal}) => {
        if (cid === 'page') {
          entered.resolve(signal)
          await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}))
        }
        mutations.push('add ' + cid)
      },
      rm: async (cid: string) => { mutations.push('remove ' + cid) }
    }})
    const workers = [runOneWorker(pinOpQueue, 'one', stop.signal, processJob)]
    const request = await entered.promise
    handleCommunityUpdate({address: 'test.bso', updateCid: 'other'}, 'test')
    if (concurrency === 2) workers.push(runOneWorker(pinOpQueue, 'two', stop.signal, processJob))
    await new Promise(resolve => setImmediate(resolve))
    const busy = db.query("SELECT id FROM _honker_live WHERE state = 'processing'").length
    t.mock.timers.tick(200_000)
    await new Promise(resolve => setImmediate(resolve))
    const cancelled = request.aborted
    stop.abort()
    await Promise.all(workers)
    assert.equal(busy, concurrency)
    assert.ok(cancelled, 'the old add must be cancelled before shutdown')
    assert.deepEqual(mutations.sort(), ['add other', 'remove page'])
    assert.equal(db.query("SELECT id FROM _honker_live WHERE queue = 'pin-op'").length, 0)
  })
}
