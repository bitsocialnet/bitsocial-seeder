import {createLogger} from '@pkcprotocol/pkc-logger'
import type {LogEntry, Logger} from '@pkcprotocol/pkc-logger'
// Enables the seeder's namespaces: a listener is only handed lines that DEBUG lets through.
import '../../lib/log.ts'

// A logger of its own root to hand to a function under test, and every entry it logs.
export const captureLog = (namespace = 'bitsocial-seeder:test') => {
  const root = createLogger({buffer: {maxBytes: 0}})
  const entries: LogEntry[] = []
  root.addListener(entry => { entries.push(entry) })
  return {
    log: root.child({namespace}),
    entries,
    messages: () => entries.map(entry => entry.msg),
    errors: () => entries.filter(entry => entry.level === 'error').map(entry => entry.msg)
  }
}

// Every entry logged into an existing root (the seeder's own, for a module that takes no
// logger) until `stop()` is called.
export const captureRoot = (root: Logger) => {
  const entries: LogEntry[] = []
  const stop = root.addListener(entry => { entries.push(entry) })
  return {entries, messages: () => entries.map(entry => entry.msg), stop}
}
