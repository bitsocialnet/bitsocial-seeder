import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import config from '../config.ts'
import {childProcessEnv, log as defaultLog} from './log.ts'
import type {Logger} from './log.ts'

// Browser reachability of the bundled daemon's kubo node, through bitsocial-cli's own
// `bitsocial reachability` commands. Nothing here issues certificates, edits the kubo config
// or opens ports: bitsocial-cli owns all of that, and the daemon keeps it renewed. The seeder
// only (1) optionally runs `reachability setup` for the operator and (2) reports what
// `reachability status` says in its own log, so "can browsers reach this seeder" is answered
// in the same place as everything else.
//
// Only ever used for a daemon this process spawned. An external daemon belongs to an operator
// who has the CLI at hand, and a votes-only seeder runs no daemon at all.

const require = createRequire(import.meta.url)
const bitsocialBinPath = () => require.resolve('@bitsocial/bitsocial-cli/bin/run')

export type CliResult = {code: number | null, stdout: string, stderr: string, timedOut: boolean}
export type RunCli = (args: string[], options: {timeoutMs: number, onLine?: (line: string) => void}) => Promise<CliResult>

// The same data path and Kubo RPC the bundled daemon was started with (lib/daemon.ts), so the
// commands act on that daemon's node and not on a default one in the home directory.
export const reachabilityArgs = (command: string, {dataPath, extra = []}: {dataPath?: string, extra?: string[]}) => [
  'reachability',
  command,
  ...extra,
  ...(dataPath ? ['--pkcOptions.dataPath', dataPath] : [])
]

// How much of each of stdout and stderr is kept for the caller. Every line still reaches
// `onLine`; this only bounds what a very chatty command can make the seeder hold in memory.
const MAX_OUTPUT_CHARS = 1024 * 1024
// How long after the kill to wait for the output pipes to close before returning anyway.
const KILL_GRACE_MS = 5000

type RunCommandOptions = {env?: NodeJS.ProcessEnv, timeoutMs: number, onLine?: (line: string) => void, killGraceMs?: number, maxOutputChars?: number}

// Runs a command to its end, or to `timeoutMs`. Exported for its tests only.
//
// 'close' is only emitted once the output pipes are closed, and a descendant of the command
// that inherited them keeps them open after the command itself was killed. So after a timeout
// this waits `killGraceMs` for 'close' and then returns regardless, dropping the pipes. The
// caller runs before community seeding starts, and must never wait on a process it does not
// own. Such a descendant is not killed: only the command itself is.
export const runCommand = (file: string, args: string[], {env, timeoutMs, onLine, killGraceMs = KILL_GRACE_MS, maxOutputChars = MAX_OUTPUT_CHARS}: RunCommandOptions) => new Promise<CliResult>(resolve => {
  const child = spawn(file, args, {env, stdio: ['ignore', 'pipe', 'pipe']})
  let stdout = ''
  let stderr = ''
  let pending = ''
  let timedOut = false
  let finished = false
  let graceTimer: NodeJS.Timeout | undefined
  const keepEnd = (text: string) => text.length > maxOutputChars ? text.slice(-maxOutputChars) : text
  const emitLines = (chunk: string) => {
    if (!onLine) {
      return
    }
    pending += chunk
    const lines = pending.split('\n')
    pending = lines.pop() as string
    for (const line of lines) {
      onLine(line)
    }
  }
  child.stdout.on('data', chunk => {
    stdout = keepEnd(stdout + chunk)
    emitLines(String(chunk))
  })
  child.stderr.on('data', chunk => {
    stderr = keepEnd(stderr + chunk)
    emitLines(String(chunk))
  })
  const finish = (code: number | null) => {
    if (finished) {
      return
    }
    finished = true
    clearTimeout(timer)
    clearTimeout(graceTimer)
    if (onLine && pending) {
      onLine(pending)
    }
    resolve({code, stdout, stderr, timedOut})
  }
  const timer = setTimeout(() => {
    timedOut = true
    child.kill('SIGKILL')
    graceTimer = setTimeout(() => {
      child.stdout.destroy()
      child.stderr.destroy()
      finish(child.exitCode)
    }, killGraceMs)
  }, timeoutMs)
  child.once('error', error => {
    stderr = keepEnd(stderr + error.message)
    finish(null)
  })
  child.once('close', code => finish(code))
})

const runBitsocialCli: RunCli = (args, {timeoutMs, onLine}) => runCommand(process.execPath, [bitsocialBinPath(), ...args], {
  // Like the daemon, the CLI gets the operator's DEBUG and not the seeder's default: its
  // output is relayed line by line, and `status --json` must stay readable.
  env: childProcessEnv({KUBO_RPC_URL: config.kuboRpcUrl, IPFS_GATEWAY_URL: config.ipfsGatewayUrl}),
  timeoutMs,
  onLine
})

// What the host needs before anything in the container may bind port 443. bitsocial-cli's own
// hint inside a container is `cap_add: [NET_BIND_SERVICE]`, which does nothing here: Docker
// only grants added capabilities to a process running as root, and this image runs as `node`.
// Verified in node:24-bookworm-slim with host networking: with and without cap_add, binding a
// port below 1024 as `node` fails with EACCES. The sysctl is per network namespace, and with
// `network_mode: host` the container shares the host's.
export const PORT_443_HOST_COMMAND = 'sudo sysctl -w net.ipv4.ip_unprivileged_port_start=443'
export const port443Hint = `in this Docker image "cap_add: NET_BIND_SERVICE" does not help, because the seeder does not run as root. To let the seeder use port 443, run this on the host and restart the container: ${PORT_443_HOST_COMMAND} (to keep it across reboots: echo 'net.ipv4.ip_unprivileged_port_start=443' | sudo tee /etc/sysctl.d/99-bitsocial-seeder.conf). Without it the seeder still works: browsers reach it through kubo's AutoTLS address on port 4001`

const setupExitMeaning = (code: number | null, timedOut: boolean) => {
  if (timedOut) return 'timed out and was stopped'
  if (code === 0) return 'finished (exit code 0)'
  if (code === 1) return 'was refused (exit code 1)'
  if (code === 2) return 'needs something from you first (exit code 2), see the lines above'
  return `failed (exit code ${code})`
}

// Runs `bitsocial reachability setup --non-interactive` once. It is safe to rerun: reruns keep
// the stored choices and only add or repair, which is what lets an operator fix something on
// the host (port 443, a firewall) and simply restart the container. Never throws and never
// fails the seeder: a seeder that browsers cannot reach still serves kubo and desktop nodes.
export const runReachabilitySetup = async ({runCli = runBitsocialCli, log = defaultLog.reachability, dataPath = config.daemon.dataPath, timeoutMs = config.daemon.reachabilitySetupTimeoutMs}: {runCli?: RunCli, log?: Logger, dataPath?: string, timeoutMs?: number} = {}) => {
  log(`running "bitsocial reachability setup" so browsers can reach this seeder (SEEDER_REACHABILITY_SETUP=true)`)
  let result: CliResult
  try {
    result = await runCli(reachabilityArgs('setup', {dataPath, extra: ['--non-interactive']}), {
      timeoutMs,
      onLine: line => {
        if (line.trim()) {
          log(`[bitsocial reachability setup] ${line}`)
        }
      }
    })
  }
  catch (error: any) {
    log.error(`bitsocial reachability setup could not be run: ${error?.message || error}. The seeder keeps running`)
    return {code: null, ok: false}
  }
  log(`bitsocial reachability setup ${setupExitMeaning(result.code, result.timedOut)}. The seeder keeps running either way`)
  if (/NET_BIND_SERVICE|setcap|ip_unprivileged_port_start/.test(result.stdout + result.stderr)) {
    log(port443Hint)
  }
  return {code: result.code, ok: result.code === 0 && !result.timedOut}
}

type Verdict = {status?: string, detail?: string}
type ReachabilityStatus = {
  connectivity?: {desktop?: Verdict, browsers?: Verdict, summary?: string},
  addresses?: string[],
  autoTlsAddresses?: string[],
  certificates?: {names?: string[], notAfter?: string, hoursLeft?: number}[],
  suggestions?: {detail?: string}[]
}

const browsersLine = ({status, detail = 'no detail given'}: Verdict) => {
  if (status === 'ok') return `browsers can reach this seeder: ${detail}`
  if (status === 'warn') return `browsers can only partly reach this seeder: ${detail}`
  if (status === 'fail') return `browsers cannot reach this seeder: ${detail}`
  return `not known yet whether browsers can reach this seeder: ${detail}`
}

// Turns `bitsocial reachability status --json` into log lines, plus a key that changes only
// when the answer does. The key leaves out the wording of each verdict (it carries handshake
// timings that differ on every run) and the hours left on a certificate.
export const describeReachability = (status: ReachabilityStatus) => {
  const browsers = status.connectivity?.browsers || {}
  const desktop = status.connectivity?.desktop || {}
  const addresses = [...(status.addresses || []), ...(status.autoTlsAddresses || []).map(address => `${address} (AutoTLS)`)]
  const certificates = status.certificates || []
  const suggestions = (status.suggestions || []).map(suggestion => suggestion.detail).filter(Boolean) as string[]
  const lines = [browsersLine(browsers)]
  lines.push(`desktop nodes (kubo/helia) ${desktop.detail || 'not known'}`)
  if (addresses.length > 0) {
    lines.push(`browser addresses announced: ${addresses.join(', ')}`)
  }
  for (const certificate of certificates) {
    lines.push(`certificate for ${(certificate.names || []).join(', ')} expires ${certificate.notAfter} (${certificate.hoursLeft} h left)`)
  }
  // Advice only when something is wrong: a working node's status still lists optional extras.
  if (browsers.status !== 'ok') {
    suggestions.forEach((suggestion, i) => lines.push(`what to do ${i + 1}: ${suggestion}`))
    if (suggestions.some(suggestion => /NET_BIND_SERVICE/.test(suggestion))) {
      lines.push(`${port443Hint}`)
    }
  }
  const key = JSON.stringify([
    browsers.status,
    desktop.status,
    [...addresses].sort(),
    certificates.map(certificate => certificate.notAfter).sort(),
    browsers.status === 'ok' ? [] : suggestions
  ])
  return {key, lines, settled: browsers.status !== undefined && browsers.status !== 'unknown'}
}

// One status read. Returns the same {key, lines, settled} shape for a failed read, so a
// broken command is reported once and not on every round.
export const readReachability = async ({runCli = runBitsocialCli, dataPath = config.daemon.dataPath, timeoutMs = 2 * 60 * 1000}: {runCli?: RunCli, dataPath?: string, timeoutMs?: number} = {}) => {
  const failed = (reason: string) => ({key: `failed: ${reason}`, lines: [`could not read "bitsocial reachability status": ${reason}`], settled: false})
  let result: CliResult
  try {
    result = await runCli(reachabilityArgs('status', {dataPath, extra: ['--json']}), {timeoutMs})
  }
  catch (error: any) {
    return failed(error?.message || String(error))
  }
  if (result.timedOut) {
    return failed('it timed out')
  }
  if (result.code !== 0) {
    return failed(`exit code ${result.code}${result.stderr.trim() ? `, ${result.stderr.trim().split('\n').at(-1)}` : ''}`)
  }
  try {
    return describeReachability(JSON.parse(result.stdout))
  }
  catch {
    return failed('its output was not JSON')
  }
}

const sleepOrAbort = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  let timer: NodeJS.Timeout | undefined
  const done = () => {
    clearTimeout(timer)
    signal.removeEventListener('abort', done)
    resolve()
  }
  timer = setTimeout(done, ms)
  timer.unref()
  signal.addEventListener('abort', done, {once: true})
})

// Logs who can reach this seeder, and again only when the answer changes. The first read
// waits a little because kubo needs peers before AutoNAT can test anything; while the answer
// is still "not known yet" it is re-read more often, so the good news is not an hour late.
export const watchReachability = async ({
  signal,
  read = readReachability,
  log = defaultLog.reachability,
  isDaemonRunning = () => true,
  firstDelayMs = config.daemon.reachabilityStatusFirstDelayMs,
  unsettledIntervalMs = config.daemon.reachabilityStatusUnsettledIntervalMs,
  intervalMs = config.daemon.reachabilityStatusIntervalMs
}: {signal: AbortSignal, read?: () => Promise<{key: string, lines: string[], settled: boolean}>, log?: Logger, isDaemonRunning?: () => boolean, firstDelayMs?: number, unsettledIntervalMs?: number, intervalMs?: number}) => {
  let lastKey: string | undefined
  await sleepOrAbort(firstDelayMs, signal)
  while (!signal.aborted) {
    let settled = false
    // A daemon that is down is reported by lib/daemon.ts; asking the CLI about it adds nothing.
    if (isDaemonRunning()) {
      const result = await read()
      if (signal.aborted) {
        return
      }
      settled = result.settled
      if (result.key !== lastKey) {
        lastKey = result.key
        result.lines.forEach(line => log(line))
      }
    }
    await sleepOrAbort(settled ? intervalMs : unsettledIntervalMs, signal)
  }
}
