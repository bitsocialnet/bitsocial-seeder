import {spawn} from 'node:child_process'
import type {ChildProcess} from 'node:child_process'
import {createRequire} from 'node:module'
import net from 'node:net'
import config from '../config.ts'
import {warnIfExistingDaemonMayBeStale} from './external-daemon-version.ts'
import {childProcessEnv, log} from './log.ts'

const require = createRequire(import.meta.url)
const bitsocialBinPath = () => require.resolve('@bitsocial/bitsocial-cli/bin/run')
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const localHostnames = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]'])

let bundledDaemon: ChildProcess | undefined
let watchedDaemon: ChildProcess | undefined
// Invalidate pending startup and failure checks even if no child is running.
let stopGeneration = 0
let exitHookInstalled = false

const parseUrl = (urlString: string) => {
  try {
    return new URL(urlString)
  }
  catch {
    return
  }
}

const getUrlPort = (url: URL) => {
  if (url.port) {
    return Number(url.port)
  }
  return url.protocol === 'https:' || url.protocol === 'wss:' ? 443 : 80
}

const getConnectHost = (hostname: string) => {
  const normalized = hostname.replace(/^\[|\]$/g, '')
  if (normalized === 'localhost' || normalized === '0.0.0.0') {
    return '127.0.0.1'
  }
  return normalized
}

export const isLocalDaemonUrl = (urlString: string) => {
  const url = parseUrl(urlString)
  return Boolean(url && localHostnames.has(url.hostname))
}

export const buildDaemonArgs = ({pkcRpcUrl, dataPath, logPath}: {pkcRpcUrl: string, dataPath?: string, logPath?: string}) => {
  const args = [bitsocialBinPath(), 'daemon', '--pkcRpcUrl', pkcRpcUrl]
  if (dataPath) {
    args.push('--pkcOptions.dataPath', dataPath)
  }
  if (logPath) {
    args.push('--logPath', logPath)
  }
  return args
}

export const isTcpEndpointReachable = (urlString: string, timeoutMs = 1000) => {
  const url = parseUrl(urlString)
  const port = url && getUrlPort(url)
  if (!url || !Number.isFinite(port)) {
    return Promise.resolve(false)
  }

  return new Promise<boolean>(resolve => {
    const socket = net.connect({host: getConnectHost(url.hostname), port: port as number, timeout: timeoutMs})
    const finish = (reachable: boolean) => {
      socket.destroy()
      resolve(reachable)
    }
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

export const isPkcRpcReady = (urlString: string, timeoutMs = 2000) => {
  const url = parseUrl(urlString)
  if (!url || typeof WebSocket !== 'function') {
    return Promise.resolve(false)
  }

  return new Promise<boolean>(resolve => {
    let settled = false
    let socket: WebSocket | undefined
    const finish = (ready: boolean) => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timeout)
      try {
        socket?.close()
      }
      catch {}
      resolve(ready)
    }
    const timeout = setTimeout(() => finish(false), timeoutMs)

    try {
      socket = new WebSocket(urlString)
      socket.addEventListener('open', () => {
        socket!.send(JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'communitiesSubscribe',
          params: []
        }))
      })
      socket.addEventListener('message', event => {
        try {
          const message = JSON.parse(event.data.toString())
          if (message.id === 1) {
            finish(Boolean(message.result?.subscriptionId))
          }
        }
        catch {
          finish(false)
        }
      })
      socket.addEventListener('error', () => finish(false))
    }
    catch {
      finish(false)
    }
  })
}

export const isKuboRpcReachable = async (urlString: string, timeoutMs = 1000) => {
  const url = parseUrl(urlString)
  if (!url) {
    return false
  }
  const versionUrl = `${urlString.replace(/\/$/, '')}/version`
  try {
    const response = await fetch(versionUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs)
    })
    return response.ok
  }
  catch {
    return false
  }
}

export const checkDaemonEndpoints = async () => {
  const [pkcPortOpen, pkcReachable, kuboReachable, pubsubReachable] = await Promise.all([
    isTcpEndpointReachable(config.pkcRpcUrl),
    isPkcRpcReady(config.pkcRpcUrl),
    isKuboRpcReachable(config.kuboRpcUrl),
    config.pubsubKuboRpcUrl === config.kuboRpcUrl ? Promise.resolve(true) : isKuboRpcReachable(config.pubsubKuboRpcUrl)
  ])
  return {
    pkcPortOpen,
    pkcReachable,
    kuboReachable,
    pubsubReachable,
    ready: pkcReachable && kuboReachable && pubsubReachable
  }
}

const prefixOutput = (prefix: string, chunk: Buffer) => {
  const text = chunk.toString()
  process.stdout.write(text.split('\n').map((line, index, lines) => {
    if (index === lines.length - 1 && line === '') {
      return ''
    }
    return `${prefix}${line}`
  }).join('\n'))
}

// Guard on exitCode/signalCode, not child.killed: killed flips to true as soon
// as the first signal is *sent*, which would turn the later SIGKILL escalation
// into a no-op for a daemon that ignores SIGINT.
const stopBundledDaemon = (signal: NodeJS.Signals = 'SIGINT') => {
  if (bundledDaemon && bundledDaemon.exitCode === null && bundledDaemon.signalCode === null) {
    bundledDaemon.kill(signal)
  }
}

// Graceful stop: SIGINT the bundled daemon so bitsocial-cli shuts down its
// communities and kubo, escalate to SIGKILL after the grace window. This module
// installs no signal handlers of its own and never calls process.exit here: the
// caller owns shutdown (start.ts runs this as one of its shutdown cleanups).
export const stopDaemon = (timeoutMs = 20000) => {
  stopGeneration++
  if (!bundledDaemon || bundledDaemon.exitCode !== null || bundledDaemon.signalCode !== null) {
    return Promise.resolve()
  }
  return new Promise<void>(resolve => {
    const killTimer = setTimeout(() => stopBundledDaemon('SIGKILL'), timeoutMs)
    bundledDaemon!.once('exit', () => {
      clearTimeout(killTimer)
      resolve()
    })
    stopBundledDaemon()
  })
}

// Last resort only: a graceful shutdown stops the daemon with stopDaemon() before exiting, and
// this catches every other way out (a crash, a second signal) so the child is never left behind.
// No signal handlers here: a second shutdown path would race the embedder's, whose exit fires
// this hook and SIGKILLs a daemon that is still stopping.
const installExitHook = () => {
  if (exitHookInstalled) {
    return
  }
  exitHookInstalled = true
  process.once('exit', () => stopBundledDaemon('SIGKILL'))
}

// True only while a daemon this process spawned is still alive. The 'exit' handler clears
// `bundledDaemon`, but it fires a tick late, so the child's own exit state is checked too.
export const isBundledDaemonRunning = () =>
  Boolean(bundledDaemon && bundledDaemon.exitCode === null && bundledDaemon.signalCode === null)

const startBundledDaemon = () => {
  const generation = stopGeneration
  const args = buildDaemonArgs({
    pkcRpcUrl: config.pkcRpcUrl,
    dataPath: config.daemon.dataPath,
    logPath: config.daemon.logPath
  })
  // DEBUG reaches the daemon as the operator set it (see childProcessEnv), so the seeder's
  // own default never changes what the daemon prints.
  const env = childProcessEnv({
    KUBO_RPC_URL: config.kuboRpcUrl,
    IPFS_GATEWAY_URL: config.ipfsGatewayUrl
  })

  log.daemon('starting bundled bitsocial daemon')
  const child = spawn(process.execPath, args, {
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  })
  bundledDaemon = child
  child.stdout.on('data', chunk => prefixOutput('[bitsocial daemon] ', chunk))
  child.stderr.on('data', chunk => prefixOutput('[bitsocial daemon] ', chunk))

  const onFailure = async (message: string, code: number) => {
    if (generation !== stopGeneration || bundledDaemon !== child || watchedDaemon !== child) {
      return
    }
    // The child may still have been starting when a retry found an external daemon.
    // Only ask the supervisor to restart us if service actually disappeared.
    const status = await checkDaemonEndpoints()
    if (generation !== stopGeneration || bundledDaemon !== child || status.ready) {
      return
    }
    log.daemon.error(message)
    process.exit(code)
  }
  child.once('error', error => {
    void onFailure(`bundled bitsocial daemon process error: ${error.message}`, 1)
  })
  child.once('exit', async (code, signal) => {
    await onFailure(`bundled bitsocial daemon exited unexpectedly (code: ${code}, signal: ${signal})`, code || 1)
    if (bundledDaemon === child) {
      bundledDaemon = undefined
      watchedDaemon = undefined
    }
  })
  installExitHook()
  return child
}

const waitForDaemon = async (daemonProcess: ChildProcess | undefined, timeoutMs: number) => {
  const deadline = Date.now() + timeoutMs
  let exit: {code: number | null, signal: NodeJS.Signals | null} | undefined
  let processError: Error | undefined
  let readySince: number | undefined
  // Named, and removed in the finally below: a retrying caller waits on the *same* child
  // process once per attempt, and `once` only detaches a listener that actually fires.
  const onProcessError = (error: Error) => {
    processError = error
  }
  const onProcessExit = (code: number | null, signal: NodeJS.Signals | null) => {
    exit = {code, signal}
  }
  daemonProcess?.once('error', onProcessError)
  daemonProcess?.once('exit', onProcessExit)

  try {
    while (Date.now() < deadline) {
      const status = await checkDaemonEndpoints()
      if (status.ready) {
        readySince = readySince || Date.now()
        if (Date.now() - readySince >= config.daemon.readyStableMs) {
          watchedDaemon = daemonProcess
          return status
        }
      }
      else {
        readySince = undefined
      }
      if (processError) {
        throw Error(`failed to start bundled bitsocial daemon: ${processError.message}`)
      }
      if (exit) {
        throw Error(`bundled bitsocial daemon exited before it was ready (code: ${exit.code}, signal: ${exit.signal})`)
      }
      await sleep(1000)
    }

    throw Error(`timed out waiting for bitsocial daemon RPCs (${config.pkcRpcUrl}, ${config.kuboRpcUrl})`)
  }
  finally {
    daemonProcess?.off('error', onProcessError)
    daemonProcess?.off('exit', onProcessExit)
  }
}

export const ensureDaemon = async () => {
  const generation = stopGeneration
  const status = await checkDaemonEndpoints()
  if (generation !== stopGeneration) {
    throw new DOMException('Daemon stopped during startup', 'AbortError')
  }
  if (status.ready) {
    // A slow child may have finished starting during retry backoff. Monitor that exact
    // child, but don't assume it owns the endpoints until we know whether they survive it.
    if (isBundledDaemonRunning()) {
      watchedDaemon = bundledDaemon
    }
    log.daemon('using existing bitsocial daemon RPCs')
    await warnIfExistingDaemonMayBeStale({pkcRpcUrl: config.pkcRpcUrl})
    return {started: false, status}
  }

  if (!config.daemon.autostart) {
    throw Error(`bitsocial daemon RPCs are not ready and SEEDER_DAEMON_AUTOSTART=false (${config.pkcRpcUrl}, ${config.kuboRpcUrl})`)
  }

  if (!isLocalDaemonUrl(config.pkcRpcUrl)) {
    throw Error(`cannot autostart a daemon for non-local PKC_RPC_URL '${config.pkcRpcUrl}'`)
  }

  // A combined seeder retries this call in the background for as long as the daemon is down,
  // and startBundledDaemon() keeps no memory of earlier calls — it just overwrites the handle
  // with a fresh spawn. Without this guard every retry would leave another daemon running,
  // all of them fighting over the PKC RPC port and the same data directory, and only the
  // newest one reachable for shutdown. Checked before the pkcPortOpen branch below because a
  // daemon we spawned ourselves is one we can watch the process of, not just poll the port of.
  if (isBundledDaemonRunning()) {
    log.daemon('bundled bitsocial daemon is already running; waiting for its RPCs')
    return {started: false, status: await waitForDaemon(bundledDaemon, config.daemon.readyTimeoutMs)}
  }

  if (status.pkcPortOpen) {
    log.daemon('PKC RPC port is open but daemon endpoints are not ready; waiting for the existing daemon')
    const readyStatus = await waitForDaemon(undefined, config.daemon.readyTimeoutMs)
    await warnIfExistingDaemonMayBeStale({pkcRpcUrl: config.pkcRpcUrl})
    return {started: false, status: readyStatus}
  }

  const daemonProcess = startBundledDaemon()
  return {started: true, status: await waitForDaemon(daemonProcess, config.daemon.readyTimeoutMs)}
}
