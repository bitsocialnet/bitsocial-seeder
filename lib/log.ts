import 'dotenv/config'
import PkcLogger, {createLogger} from '@pkcprotocol/pkc-logger'
import type {Logger} from '@pkcprotocol/pkc-logger'

export type {Logger}

// The seeder's own lines, and the two libraries that log inside this process: pubsub-voting
// (the votes half) and pkc-js (the RPC client the community half talks to the daemon with).
// Their log and error lines print by default; their trace lines do not.
export const DEFAULT_LOG_FAMILIES = ['bitsocial-seeder', 'pubsub-voting', 'pkc-js']

const splitPatterns = (value: string) => value.split(/[\s,]+/).filter(Boolean)

// True when a DEBUG pattern that turns lines on (not a `-` exclusion) reaches into `family`:
// `pkc-js:*`, `pkc-js:community:trace`, `pkc*`, `*`.
const namesFamily = (pattern: string, family: string) => {
  const prefix = pattern.split('*')[0]
  if (prefix === family || prefix.startsWith(`${family}:`)) {
    return true
  }
  return pattern.includes('*') && `${family}:`.startsWith(prefix)
}

// What `debug` is told to print: the defaults, plus whatever the operator put in DEBUG.
//
// DEBUG only ever adds. An exclusion in `debug` cannot be overridden by a later pattern, so
// the default "no trace lines" exclusion of a family is left out as soon as DEBUG names that
// family. That is how trace is turned on: `DEBUG=pkc-js:*` prints pkc-js with its trace lines
// and leaves the other two families at their default. An operator's own exclusions
// (`-pkc-js:*`) are passed through and win, as they do in `debug`.
export const buildDebugNamespaces = (operatorDebug?: string) => {
  const operator = splitPatterns(operatorDebug || '')
  const enabling = operator.filter(pattern => !pattern.startsWith('-'))
  const defaults = DEFAULT_LOG_FAMILIES.flatMap(family => enabling.some(pattern => namesFamily(pattern, family))
    ? [`${family}:*`]
    // Both spellings: pkc-logger prints a trace line under `<namespace>:trace`, and failing
    // that under `<family>:trace`, which `<family>:*` would otherwise let through.
    : [`${family}:*`, `-${family}:*:trace`, `-${family}:trace`])
  return [...defaults, ...operator].join(',')
}

// An empty DEBUG, or DEBUG=0, means "not set" (the bundled daemon reads it the same way).
export const parseOperatorDebug = (value?: string) => {
  const trimmed = value?.trim()
  return trimmed && trimmed !== '0' ? trimmed : undefined
}

// Read before enable() below, which writes its argument back into process.env.DEBUG.
export const operatorDebug = parseOperatorDebug(process.env.DEBUG)

PkcLogger.enable(buildDebugNamespaces(operatorDebug))

// The environment for a process the seeder starts (the bundled daemon, the bitsocial CLI):
// DEBUG is what the operator set, or absent, never the seeder's own default. Otherwise the
// seeder's namespaces would replace the daemon's own default and change what it prints.
export const childProcessEnv = (extra: NodeJS.ProcessEnv = {}, {debug}: {debug?: string} = {debug: operatorDebug}): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {...process.env, ...extra}
  if (debug === undefined) {
    delete env.DEBUG
  }
  else {
    env.DEBUG = debug
  }
  return env
}

// One root for the whole process. It has no namespace of its own, so the libraries handed
// this root (pkc-js, pubsub-voting) keep their own namespaces, and a listener on it sees
// every line. Nothing reads the in-memory buffer, so it is off.
export const rootLogger = createLogger({buffer: {maxBytes: 0}})

const area = (name: string) => rootLogger.child({namespace: `bitsocial-seeder:${name}`})

export const log = {
  // start.ts: startup, the worker loops, shutdown, update notices
  start: area('start'),
  // the bundled or external bitsocial daemon and the seeder's RPC connection to it
  daemon: area('daemon'),
  // whether browsers can reach the bundled daemon
  reachability: area('reachability'),
  // fetching the community lists
  discover: area('discover'),
  // subscribing to, pinning and providing communities
  communities: area('communities'),
  // the votes node and its contests
  votes: area('votes'),
  // the SQLite database and the state kept in it
  db: area('db')
}

// A .bso name has a dot, a public key (a base58 IPNS key) never does.
const isName = (identifier: unknown): identifier is string => typeof identifier === 'string' && identifier.includes('.')
const isPublicKey = (identifier: unknown): identifier is string => typeof identifier === 'string' && identifier !== '' && !identifier.includes('.')

// The tags of a line about one community, from whatever identifiers are at hand (a public
// key, a name, or an address that is one or the other). `publicKey` is the tag pkc-js and
// the daemon use, so one grep finds a community in both logs.
export const communityTags = (...identifiers: unknown[]) => ({
  publicKey: identifiers.find(isPublicKey),
  name: identifiers.find(isName)
})

export const communityLog = (...identifiers: unknown[]) => log.communities.child({tags: communityTags(...identifiers)})

export const errorMessage = (error: any) => error?.message || String(error)
