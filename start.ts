import 'dotenv/config'
import yargs from 'yargs/yargs'
import {hideBin} from 'yargs/helpers'
const argv = yargs(hideBin(process.argv)).argv
import config from './config.ts'
import {errorMessage, log as logs} from './lib/log.ts'
import {db} from './lib/db.ts'
import {discoverCommunitiesFromLists} from './lib/discover-communities.ts'
import {ensureDaemon, isBundledDaemonRunning, stopDaemon} from './lib/daemon.ts'
import {runReachabilitySetup, watchReachability} from './lib/reachability.ts'
import seederState from './lib/seeder-state.ts'
import {checkRuntimeDependencyUpdates, checkForUpdate} from './lib/update-check.ts'

const log = logs.start
log({argv})

// Either half can be switched off (COMMUNITY_LIST_SOURCES=none / VOTES_MANIFEST_SOURCES=none),
// so a votes-only seeder is a supported config — only *both* off is a misconfiguration.
const communitiesEnabled = Boolean(
  config?.seeding?.communityListSources?.length || config?.seeding?.communityExtraListSources?.length
)
const votesEnabled = config.votes.manifestSources.length > 0

if (!communitiesEnabled && !votesEnabled) {
  log(`nothing to seed: both 'seeding.communityListSources' (COMMUNITY_LIST_SOURCES) and 'votes.manifestSources' (VOTES_MANIFEST_SOURCES) are empty`)
  process.exit()
}

// --- graceful shutdown ---
// Aborts all the long-running worker loops and the scheduler, then closes the
// SQLite database. honker's polling thread also stops on db.close().
const abortController = new AbortController()
const {signal} = abortController

let shuttingDown = false
// Async teardown hooks (e.g. the votes seeder flushing its checkpoint snapshot) that should
// finish inside the shutdown grace window; failures never block exit.
const shutdownCleanups: (() => any)[] = []
// A bundled daemon is stopped here, as one of the cleanups, so this is the only place that
// decides when the process exits: bitsocial-cli gets to stop its communities and its Kubo, and
// a daemon that exits first cannot cut off the votes checkpoint flush. stopDaemon() SIGKILLs
// it after this long, and resolves at once when there is no bundled daemon.
const daemonStopGraceMs = 20000
if (communitiesEnabled) {
  shutdownCleanups.push(() => stopDaemon(daemonStopGraceMs))
}
const shutdown = (signum: string) => {
  if (shuttingDown) {
    process.exit(1)
  }
  shuttingDown = true
  log(`received ${signum}, shutting down`)
  abortController.abort()
  const exit = () => {
    try { db.close() } catch {}
    process.exit(0)
  }
  // Exit as soon as the cleanups settle — voter.destroy() is what flushes the debounced
  // checkpoint write, so cutting it off at a fixed sleep could lose votes on a slow disk —
  // with the grace timer as the backstop against a hung cleanup. With a bundled daemon to stop
  // the backstop outlasts stopDaemon()'s own SIGKILL deadline; exiting first would fire
  // lib/daemon.ts's exit hook and SIGKILL a daemon that is still shutting down.
  setTimeout(exit, isBundledDaemonRunning() ? daemonStopGraceMs + 5000 : 5000).unref()
  Promise.allSettled(shutdownCleanups.map(async cleanup => cleanup())).then(exit)
}
// process.on, not process.once: pkc-js bundles proper-lock-file, whose signal-exit hook
// re-raises the signal with the default action (killing the process, exit status SIGINT)
// whenever it finds itself the only listener left. A once-listener is detached before it
// runs, so the shutdown below would be cut off; a persistent one keeps signal-exit idle, and
// the shuttingDown guard already turns a repeated signal into an immediate exit.
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

// A sleep that returns early on shutdown, so a long daemon-retry backoff cannot hold the
// process past the shutdown backstop. The listener is removed on both paths: an { once: true }
// listener is only detached by the platform when the event actually fires, and every timer
// that expires normally would otherwise leave one behind on a process-lifetime signal.
const sleepOrAbort = (ms: number) => new Promise<void>(resolve => {
  let timer: NodeJS.Timeout | undefined
  const done = () => {
    clearTimeout(timer)
    signal.removeEventListener('abort', done)
    resolve()
  }
  timer = setTimeout(done, ms)
  signal.addEventListener('abort', done, {once: true})
})

// --- tick queues ---
// Each periodic task is its own queue. The scheduler fires by enqueueing a
// row onto that queue; a worker claims, runs the function, and acks. We use
// maxAttempts=1 because if the tick fails the next scheduler firing re-runs
// it anyway — no value in honker's retry/backoff path for idempotent ticks.
const tickQueue = (name: string) => db.queue(name, {maxAttempts: 1, visibilityTimeoutS: 600})

const discoverTickQ = tickQueue('discover-tick')
const subscribeTickQ = tickQueue('subscribe-tick')
const pubsubTickQ = tickQueue('pubsub-tick')
const updateCheckTickQ = tickQueue('update-check-tick')

const runTickWorker = async (queue: any, workerId: string, processFn: () => any) => {
  for await (const job of queue.claim(workerId, {signal})) {
    try {
      await processFn()
    }
    catch (error: any) {
      log.error(`${workerId} error: ${errorMessage(error)}`)
    }
    try { job.ack() } catch {}
  }
}

// honker's scheduler is leader-elected and addressable: each entry is a row
// in _honker_scheduler_tasks keyed by name. Calling add() again with the same
// name is a no-op, so re-registering on every startup is safe. The leader loop
// re-reads the table every iteration, so entries added after run() starts are
// picked up within a heartbeat — which is what lets the community entries wait
// for the daemon without their ticks piling up unclaimed in the meantime.
const scheduler = db.scheduler()
const everyS = (ms: any) => `@every ${Math.max(1, Math.floor(Number(ms) / 1000))}s`

// Those rows persist, so an earlier run's entries keep firing on this boot even for a half that
// is now off (COMMUNITY_LIST_SOURCES=none, VOTES_MANIFEST_SOURCES=none) or, for the community
// half, not started yet: their ticks would pile up unclaimed and then all run back to back once
// a worker drains them. Drop them; each half re-adds its own entries once its workers exist.
for (const name of ['discover-tick', 'subscribe-tick', 'pubsub-tick', 'votes-tick']) {
  scheduler.remove(name)
}

// --- update check worker (no daemon dependency, start immediately) ---
runTickWorker(updateCheckTickQ, 'update-check-worker', async () => {
  if (config.updateCheck.enabled === false) {
    return
  }
  await checkForUpdate({timeoutMs: config.updateCheck.timeoutMs})
  await checkRuntimeDependencyUpdates({timeoutMs: config.updateCheck.timeoutMs})
}).catch(error => log.error(`update-check worker exited: ${errorMessage(error)}`))

if (config.updateCheck.enabled !== false) {
  updateCheckTickQ.enqueue({reason: 'startup'})
}

// --- votes seeding workers (no daemon dependency; lazy import so the embedded libp2p node
// only exists when configured) ---
let votesTickQ
if (votesEnabled) {
  const {votesTick, destroyVotesSeeder} = await import('./lib/votes/seeder.ts')
  shutdownCleanups.push(destroyVotesSeeder)
  votesTickQ = tickQueue('votes-tick')
  runTickWorker(votesTickQ, 'votes-worker', () => votesTick())
    .catch(error => log.error(`votes worker exited: ${errorMessage(error)}`))
  votesTickQ.enqueue({reason: 'startup'})
}

// --- community seeding (skipped entirely on a votes-only seeder) ---
//
// Only the community half talks to the daemon: it needs the PKC RPC to subscribe to
// community updates and Kubo to pin and to run pubsub. The votes half is self-contained
// (its own Helia node, its own blockstore, chain reads and .bso resolution straight over
// HTTP RPC), so a votes-only seeder must neither require a daemon nor spawn one. Autostarting
// there is actively harmful: a votes-only container restarting while the machine's real
// daemon is down claims the PKC RPC port with a bundled daemon nothing talks to, and then the
// real daemon cannot come back without manual intervention.
const startCommunitySeeding = async () => {
  // --- discover loop ---
  runTickWorker(discoverTickQ, 'discover-worker', () => discoverCommunitiesFromLists())
    .catch(error => log.error(`discover worker exited: ${errorMessage(error)}`))

  discoverTickQ.enqueue({reason: 'startup'})

  // Re-enqueue on every wait iteration so a transient failure on the first
  // discover (e.g. network blip, GitHub rate limit) recovers on the next 10s
  // tick instead of hanging the boot. Mirrors the recovery behavior the old
  // setInterval-based discovery had before the honker migration.
  // Wait for this run's discovery even with cached state: an older unlimited
  // selection must not subscribe before the new cap and extra lists are applied.
  while (
    !(seederState as {discoveryCompleted?: boolean}).discoveryCompleted
  ) {
    if (signal.aborted) {
      return
    }
    log('no communities discovered yet, checking again in 10 seconds...')
    await sleepOrAbort(10000)
    discoverTickQ.enqueue({reason: 'startup-retry'})
  }
  if (signal.aborted) {
    return
  }

  // --- seeding workers (lazy import so bitsocial.ts + pkc handles initialize after daemon is ready) ---
  const {
    subscribeCommunitiesUpdates,
    joinPubsubTopics,
    providePubsubTopicRoutingCids,
    spawnPinWorkers
  } = await import('./lib/seed-communities.ts')

  runTickWorker(subscribeTickQ, 'subscribe-worker', () => subscribeCommunitiesUpdates())
    .catch(error => log.error(`subscribe worker exited: ${errorMessage(error)}`))

  runTickWorker(pubsubTickQ, 'pubsub-worker', async () => {
    await joinPubsubTopics()
    await providePubsubTopicRoutingCids()
  }).catch(error => log.error(`pubsub-tick worker exited: ${errorMessage(error)}`))

  for (const pinWorker of spawnPinWorkers(signal)) {
    pinWorker.catch(error => log.error(`pin worker exited: ${errorMessage(error)}`))
  }

  subscribeTickQ.enqueue({reason: 'startup'})
  pubsubTickQ.enqueue({reason: 'startup'})

  // Registered here, not at boot: the scheduler starts before the daemon is up on a combined
  // seeder, and entries added while nothing is claiming their queues would just pile ticks up
  // and then run them all at once. The scheduler picks these up within a heartbeat.
  scheduler.add({
    name: 'discover-tick',
    queue: 'discover-tick',
    schedule: everyS(config.seeding.discoverIntervalMs),
    payload: {}
  })
  scheduler.add({
    name: 'subscribe-tick',
    queue: 'subscribe-tick',
    schedule: everyS(10 * 60 * 1000),
    payload: {}
  })
  scheduler.add({
    name: 'pubsub-tick',
    queue: 'pubsub-tick',
    schedule: everyS(60 * 1000),
    payload: {}
  })
}

// Retry rather than give up: ensureDaemon() is one-shot — with autostart off it throws the
// moment the RPCs are unreachable, and with autostart on it gives up after readyTimeoutMs. A
// single background attempt would leave community seeding dead for the process lifetime after
// one blip, with no exit for the supervisor to restart. Backs off because the ready probe
// opens a real WebSocket and sends a subscribe, so a tight loop would hammer a daemon that is
// merely slow to boot. ensureDaemon() is safe to call repeatedly: it reuses a bundled daemon
// it already spawned instead of starting a second one.
const daemonRetryBaseMs = 10 * 1000
const daemonRetryMaxMs = 5 * 60 * 1000
const waitForDaemonWithBackoff = async () => {
  for (let attempt = 1; !signal.aborted; attempt++) {
    try {
      await ensureDaemon()
      return true
    }
    catch (error: any) {
      if (signal.aborted) {
        return false
      }
      const waitMs = Math.min(daemonRetryMaxMs, daemonRetryBaseMs * 2 ** Math.min(attempt - 1, 5))
      log.error(`community seeding is DOWN, attempt ${attempt} to reach the bitsocial daemon failed: ${error?.message || error} — votes seeding is unaffected; retrying in ${Math.round(waitMs / 1000)}s`)
      await sleepOrAbort(waitMs)
    }
  }
  return false
}

// Browser reachability, only for a daemon this process spawned (an external daemon is its
// operator's to set up, with their own CLI). Runs after the daemon is ready and BEFORE the
// community workers start: setup can make the daemon restart kubo to apply new listeners, and
// kubo forgets its pubsub subscriptions when it restarts, so it must happen before the seeder
// joins any topic. Setup never throws; the daemon is then awaited again in case kubo is
// coming back up.
const setUpReachability = async (waitForDaemon: () => Promise<unknown>) => {
  if (!isBundledDaemonRunning() || signal.aborted) {
    return
  }
  if (config.daemon.reachabilitySetup) {
    await runReachabilitySetup()
    if (signal.aborted) return
    await waitForDaemon()
  }
  watchReachability({signal, isDaemonRunning: isBundledDaemonRunning})
    .catch(error => log.error(`reachability watcher exited: ${errorMessage(error)}`))
}

if (communitiesEnabled && votesEnabled) {
  // A combined seeder must not let a daemon outage take down a votes half that needs no
  // daemon at all. Exiting here used to crash-loop the container under `restart:
  // unless-stopped`, and every restart re-ran the votes cold join and re-announced to the
  // routers — degrading the votes seeding this machine exists to provide, for a reason
  // unrelated to it. So: keep serving what we can, and bring the community half up whenever
  // the daemon shows up.
  waitForDaemonWithBackoff()
    .then(async ready => {
      if (ready) {
        await setUpReachability(waitForDaemonWithBackoff)
        await startCommunitySeeding()
      }
    })
    .catch(error => log.error(`community seeding failed to start: ${errorMessage(error)}`))
}
else if (communitiesEnabled) {
  // Communities-only: nothing would be left running, so fail fast and let the supervisor
  // restart us. That is a clearer signal than idling with no daemon and nothing to seed.
  try {
    await ensureDaemon()
    await setUpReachability(ensureDaemon)
  }
  catch (error: any) {
    // A shutdown signal stops a bundled daemon that is still booting, which fails
    // ensureDaemon(); shutdown() owns the exit then.
    if (!signal.aborted) {
      log.error(errorMessage(error))
      process.exit(1)
    }
  }
  if (!signal.aborted) {
    await startCommunitySeeding()
  }
}
else {
  log('community seeding disabled (COMMUNITY_LIST_SOURCES=none), seeding votes only (no bitsocial daemon needed)')
}

// --- register scheduler entries (durable periodic re-enqueue) ---
//
// The community entries are registered by startCommunitySeeding() instead of here, because
// they must not fire before the workers that drain their queues exist.
if (config.updateCheck.enabled !== false) {
  scheduler.add({
    name: 'update-check-tick',
    queue: 'update-check-tick',
    schedule: everyS(config.updateCheck.intervalMs),
    payload: {}
  })
}
if (votesEnabled) {
  scheduler.add({
    name: 'votes-tick',
    queue: 'votes-tick',
    schedule: everyS(config.votes.reconcileIntervalMs),
    payload: {}
  })
}

scheduler.run('bitsocial-seeder', signal)
  .catch(error => log.error(`scheduler exited: ${errorMessage(error)}`))
