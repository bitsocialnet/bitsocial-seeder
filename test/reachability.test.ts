import assert from 'node:assert/strict'
import test from 'node:test'
import config from '../config.ts'
import {
  describeReachability,
  PORT_443_HOST_COMMAND,
  reachabilityArgs,
  readReachability,
  runCommand,
  runReachabilitySetup,
  watchReachability
} from '../lib/reachability.ts'
import type {CliResult, RunCli} from '../lib/reachability.ts'

const cliResult = (overrides: Partial<CliResult> = {}): CliResult => ({code: 0, stdout: '', stderr: '', timedOut: false, ...overrides})

// The shape of `bitsocial reachability status --json` (bitsocial-cli 0.20.1) on a node with
// both WSS addresses working.
const reachableStatus = {
  configured: true,
  enabled: true,
  mode: 'ip+autotls',
  addresses: ['/ip4/203.0.113.7/tcp/443/tls/sni/203.0.113.7/ws'],
  autoTlsAddresses: ['/dns4/203-0-113-7.k51example.libp2p.direct/tcp/4001/tls/ws'],
  certificates: [{names: ['203.0.113.7'], notAfter: '2026-12-06T10:00:00.000Z', hoursLeft: 140}],
  connectivity: {
    desktop: {status: 'ok', detail: 'can connect (AutoNAT reached /ip4/203.0.113.7/udp/4001/quic-v1)'},
    browsers: {status: 'ok', detail: 'should be able to connect over WSS (a handshake from this machine succeeded through /ip4/203.0.113.7/tcp/443/tls/sni/203.0.113.7/ws in 0.4 s)'}
  },
  suggestions: [{id: 'udp-443', detail: 'optional extra'}]
}

test('reachability: the SEEDER_REACHABILITY_SETUP default is off outside docker-compose', () => {
  if (!process.env.SEEDER_REACHABILITY_SETUP) {
    assert.equal(config.daemon.reachabilitySetup, false)
  }
})

test('reachability: commands target the bundled daemon data path', () => {
  assert.deepEqual(reachabilityArgs('status', {dataPath: '/data/bitsocial', extra: ['--json']}), ['reachability', 'status', '--json', '--pkcOptions.dataPath', '/data/bitsocial'])
  assert.deepEqual(reachabilityArgs('setup', {extra: ['--non-interactive']}), ['reachability', 'setup', '--non-interactive'])
})

test('reachability: a reachable node logs that browsers can connect, its addresses and certificate expiry, and no advice', () => {
  const {lines, settled} = describeReachability(reachableStatus)
  assert.equal(settled, true)
  assert.deepEqual(lines, [
    'reachability: browsers can reach this seeder: should be able to connect over WSS (a handshake from this machine succeeded through /ip4/203.0.113.7/tcp/443/tls/sni/203.0.113.7/ws in 0.4 s)',
    'reachability: desktop nodes (kubo/helia) can connect (AutoNAT reached /ip4/203.0.113.7/udp/4001/quic-v1)',
    'reachability: browser addresses announced: /ip4/203.0.113.7/tcp/443/tls/sni/203.0.113.7/ws, /dns4/203-0-113-7.k51example.libp2p.direct/tcp/4001/tls/ws (AutoTLS)',
    'reachability: certificate for 203.0.113.7 expires 2026-12-06T10:00:00.000Z (140 h left)'
  ])
})

test('reachability: an unreachable node logs the reason and what to do, with the host command when the CLI suggests cap_add', () => {
  const {lines, settled} = describeReachability({
    connectivity: {
      desktop: {status: 'ok', detail: 'can connect'},
      browsers: {status: 'fail', detail: 'cannot connect directly; run: bitsocial reachability setup'}
    },
    suggestions: [{detail: 'Add cap_add: [NET_BIND_SERVICE] to your compose file'}]
  })
  assert.equal(settled, true)
  assert.equal(lines[0], 'reachability: browsers cannot reach this seeder: cannot connect directly; run: bitsocial reachability setup')
  assert.equal(lines[2], 'reachability: what to do 1: Add cap_add: [NET_BIND_SERVICE] to your compose file')
  assert.match(lines[3], /"cap_add: NET_BIND_SERVICE" does not help/)
  assert.ok(lines[3].includes(PORT_443_HOST_COMMAND))
})

test('reachability: warn and unknown verdicts are worded as partial and not known yet', () => {
  const warn = describeReachability({connectivity: {browsers: {status: 'warn', detail: 'WebTransport only'}}})
  assert.equal(warn.lines[0], 'reachability: browsers can only partly reach this seeder: WebTransport only')
  assert.equal(warn.settled, true)
  const unknown = describeReachability({connectivity: {browsers: {status: 'unknown', detail: 'AutoNAT has not tested'}}})
  assert.equal(unknown.lines[0], 'reachability: not known yet whether browsers can reach this seeder: AutoNAT has not tested')
  assert.equal(unknown.settled, false)
  // A JSON document without the expected fields still yields lines and is never "settled".
  assert.equal(describeReachability({}).settled, false)
})

test('reachability: the change key ignores handshake timings and hours left, and follows status, addresses and expiry', () => {
  const base = describeReachability(reachableStatus).key
  const retimed = structuredClone(reachableStatus)
  retimed.connectivity.browsers.detail = retimed.connectivity.browsers.detail.replace('0.4 s', '0.9 s')
  retimed.certificates[0].hoursLeft = 139
  assert.equal(describeReachability(retimed).key, base)

  const failed = structuredClone(reachableStatus)
  failed.connectivity.browsers.status = 'fail'
  assert.notEqual(describeReachability(failed).key, base)
  const lostAddress = structuredClone(reachableStatus)
  lostAddress.autoTlsAddresses = []
  assert.notEqual(describeReachability(lostAddress).key, base)
  const renewed = structuredClone(reachableStatus)
  renewed.certificates[0].notAfter = '2026-12-12T10:00:00.000Z'
  assert.notEqual(describeReachability(renewed).key, base)
})

test('reachability: status is read with --json and a failing command is reported, never thrown', async () => {
  const calls: string[][] = []
  const ok = await readReachability({
    dataPath: '/data/bitsocial',
    runCli: async args => {
      calls.push(args)
      return cliResult({stdout: JSON.stringify(reachableStatus)})
    }
  })
  assert.deepEqual(calls, [['reachability', 'status', '--json', '--pkcOptions.dataPath', '/data/bitsocial']])
  assert.match(ok.lines[0], /browsers can reach this seeder/)

  const cases: [RunCli, RegExp][] = [
    [async () => cliResult({code: 1, stderr: 'warning\nkubo is not running'}), /exit code 1, kubo is not running/],
    [async () => cliResult({timedOut: true, code: null}), /it timed out/],
    [async () => cliResult({stdout: 'not json'}), /its output was not JSON/],
    [async () => { throw Error('spawn failed') }, /spawn failed/]
  ]
  for (const [runCli, expected] of cases) {
    const result = await readReachability({runCli})
    assert.equal(result.settled, false)
    assert.match(result.key, /^failed: /)
    assert.match(result.lines[0], expected)
  }
})

test('reachability: setup runs non-interactively, relays its output, and reports every outcome without throwing', async () => {
  const run = async (runCli: RunCli) => {
    const logs: string[] = []
    const result = await runReachabilitySetup({runCli, log: line => logs.push(line), dataPath: '/data/bitsocial', timeoutMs: 1234})
    return {logs, result}
  }

  const calls: any[] = []
  const done = await run(async (args, options) => {
    calls.push([args, options.timeoutMs])
    options.onLine?.('AutoTLS address works')
    options.onLine?.('   ')
    return cliResult({stdout: 'AutoTLS address works\n'})
  })
  assert.deepEqual(calls, [[['reachability', 'setup', '--non-interactive', '--pkcOptions.dataPath', '/data/bitsocial'], 1234]])
  assert.deepEqual(done.result, {code: 0, ok: true})
  assert.deepEqual(done.logs.slice(1), [
    '[bitsocial reachability setup] AutoTLS address works',
    'bitsocial reachability setup finished (exit code 0). The seeder keeps running either way'
  ])

  // Caddy may not bind 443: the CLI's container hint is cap_add, which does not work in this image.
  const denied = await run(async () => cliResult({code: 2, stdout: 'Add cap_add: NET_BIND_SERVICE to your compose file and publish 443/udp.'}))
  assert.deepEqual(denied.result, {code: 2, ok: false})
  assert.match(denied.logs.at(-2)!, /needs something from you first \(exit code 2\)/)
  assert.ok(denied.logs.at(-1)!.includes(PORT_443_HOST_COMMAND))

  assert.match((await run(async () => cliResult({code: 1}))).logs.at(-1)!, /was refused \(exit code 1\)/)
  const timedOut = await run(async () => cliResult({code: null, timedOut: true}))
  assert.deepEqual(timedOut.result, {code: null, ok: false})
  assert.match(timedOut.logs.at(-1)!, /timed out and was stopped/)
  const threw = await run(async () => { throw Error('ENOENT') })
  assert.deepEqual(threw.result, {code: null, ok: false})
  assert.match(threw.logs.at(-1)!, /could not be run: ENOENT/)
})

test('reachability: the watcher logs on change only, re-reads sooner while unknown, and skips a stopped daemon', async () => {
  const abortController = new AbortController()
  const logs: string[] = []
  const answers = [
    {key: 'unknown', lines: ['unknown yet'], settled: false},
    {key: 'unknown', lines: ['unknown yet'], settled: false},
    {key: 'ok', lines: ['browsers can connect', 'addresses'], settled: true},
    {key: 'ok', lines: ['browsers can connect', 'addresses'], settled: true},
    {key: 'fail', lines: ['browsers cannot connect'], settled: true}
  ]
  let reads = 0
  let daemonRunning = false
  const readTimes: number[] = []
  const startedAt = Date.now()
  const watching = watchReachability({
    signal: abortController.signal,
    log: line => logs.push(line),
    isDaemonRunning: () => daemonRunning,
    firstDelayMs: 20,
    unsettledIntervalMs: 20,
    intervalMs: 120,
    read: async () => {
      readTimes.push(Date.now() - startedAt)
      const answer = answers[Math.min(reads, answers.length - 1)]
      reads++
      if (reads === answers.length) {
        abortController.abort()
      }
      return answer
    }
  })
  // While the daemon is down nothing is read.
  await new Promise(resolve => setTimeout(resolve, 70))
  assert.equal(reads, 0)
  daemonRunning = true
  await watching

  assert.equal(reads, 5)
  // The fifth answer arrived after the abort, so it is not logged.
  assert.deepEqual(logs, ['unknown yet', 'browsers can connect', 'addresses'])
  // Unsettled answers are followed by the short interval, settled ones by the long one.
  assert.ok(readTimes[2] - readTimes[0] < 110, `unknown answers should be re-read quickly: ${readTimes}`)
  assert.ok(readTimes[4] - readTimes[3] >= 100, `a settled answer should wait the full interval: ${readTimes}`)
})

test('reachability: the watcher stops during its first delay when the seeder shuts down', async () => {
  const abortController = new AbortController()
  let reads = 0
  const watching = watchReachability({signal: abortController.signal, firstDelayMs: 60_000, read: async () => {
    reads++
    return {key: 'x', lines: [], settled: true}
  }})
  abortController.abort()
  await watching
  assert.equal(reads, 0)
})

// A CLI that leaves a descendant holding its stdout and stderr: the descendant outlives the
// kill, so the pipes stay open and 'close' is not emitted until the descendant ends too.
const cliLeavingADescendant = `
  const {spawn} = require('node:child_process')
  spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], {stdio: 'inherit'})
  console.log('descendant started')
  setTimeout(() => {}, 60000)
`

test('reachability: a command that times out returns even when a descendant keeps its output pipes open', async () => {
  const lines: string[] = []
  const startedAt = Date.now()
  const result = await runCommand(process.execPath, ['-e', cliLeavingADescendant], {timeoutMs: 1000, killGraceMs: 200, onLine: line => lines.push(line)})
  const elapsedMs = Date.now() - startedAt
  assert.equal(result.timedOut, true)
  assert.ok(elapsedMs < 4000, `returned after ${elapsedMs} ms, which means it waited for the descendant`)
  assert.deepEqual(lines, ['descendant started'])
})

test('reachability: a command that cannot be started is reported once', async () => {
  const lines: string[] = []
  const result = await runCommand('/nonexistent/bitsocial-seeder-test-binary', [], {timeoutMs: 5000, onLine: line => lines.push(line)})
  assert.equal(result.code, null)
  assert.equal(result.timedOut, false)
  assert.match(result.stderr, /ENOENT/)
  assert.equal(result.stderr.match(/ENOENT/g)?.length, 1)
})

test('reachability: kept output is bounded to its last part while every line is still relayed', async () => {
  let relayed = 0
  const script = `for (let i = 0; i < 2000; i++) console.log(String(i).padStart(99, '0'))`
  const result = await runCommand(process.execPath, ['-e', script], {timeoutMs: 20000, maxOutputChars: 10_000, onLine: () => relayed++})
  assert.equal(result.code, 0)
  assert.equal(relayed, 2000)
  assert.equal(result.stdout.length, 10_000)
  assert.ok(result.stdout.endsWith(`${'1999'.padStart(99, '0')}\n`))
})
