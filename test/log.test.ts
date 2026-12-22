import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import PkcLogger from '@pkcprotocol/pkc-logger'
import {buildDebugNamespaces, childProcessEnv, communityTags, log, operatorDebug, parseOperatorDebug, rootLogger} from '../lib/log.ts'
import {captureRoot} from './helpers/capture-log.ts'

const printed = (namespaces: string, name: string) => {
  PkcLogger.enable(namespaces)
  return PkcLogger.enabled(name)
}

test('log: by default the seeder, pubsub-voting and pkc-js print their log and error lines, not trace', () => {
  const restore = process.env.DEBUG
  try {
    const namespaces = buildDebugNamespaces(undefined)
    for (const family of ['bitsocial-seeder:votes', 'pubsub-voting:name-resolver:bso', 'pkc-js:community']) {
      assert.equal(printed(namespaces, family), true, family)
      assert.equal(printed(namespaces, `${family}:error`), true, `${family}:error`)
      assert.equal(printed(namespaces, `${family}:trace`), false, `${family}:trace`)
    }
    // pkc-logger falls back to these when the full trace namespace is off.
    for (const fallback of ['bitsocial-seeder:trace', 'pubsub-voting:trace', 'pkc-js:trace']) {
      assert.equal(printed(namespaces, fallback), false, fallback)
    }

    // The same, through loggers: nothing of a trace line reaches a listener, which is only
    // handed what is printed.
    PkcLogger.enable(namespaces)
    const captured = captureRoot(rootLogger)
    try {
      for (const namespace of ['bitsocial-seeder:votes', 'pubsub-voting:name-resolver:bso', 'pkc-js:community']) {
        const logger = rootLogger.child({namespace})
        logger.trace('a trace line')
        logger('a log line')
        logger.error('an error line')
      }
    }
    finally {
      captured.stop()
    }
    assert.deepEqual(captured.entries.map(entry => entry.level), ['log', 'error', 'log', 'error', 'log', 'error'])
    assert.equal(printed(namespaces, 'libp2p:gossipsub'), false)
  }
  finally {
    PkcLogger.enable(restore!)
  }
})

test('log: DEBUG adds to the defaults, turns on the trace lines of a family it names, and can exclude', () => {
  const restore = process.env.DEBUG
  try {
    // Another library: added, and the three defaults stay as they were.
    let namespaces = buildDebugNamespaces('libp2p:gossipsub*')
    assert.equal(printed(namespaces, 'libp2p:gossipsub'), true)
    assert.equal(printed(namespaces, 'bitsocial-seeder:votes'), true)
    assert.equal(printed(namespaces, 'pkc-js:community:trace'), false)

    // Naming one family turns its trace lines on and leaves the others alone.
    for (const debug of ['pkc-js:*', 'pkc*', 'pkc-js:community:trace']) {
      namespaces = buildDebugNamespaces(debug)
      assert.equal(printed(namespaces, 'pkc-js:community:trace'), true, debug)
      assert.equal(printed(namespaces, 'pkc-js:community'), true, debug)
      assert.equal(printed(namespaces, 'bitsocial-seeder:trace'), false, debug)
      assert.equal(printed(namespaces, 'bitsocial-seeder:votes:trace'), false, debug)
      assert.equal(printed(namespaces, 'pubsub-voting:voter:trace'), false, debug)
    }
    namespaces = buildDebugNamespaces('*')
    assert.equal(printed(namespaces, 'bitsocial-seeder:votes:trace'), true)

    // An exclusion wins, also over a default.
    namespaces = buildDebugNamespaces('-pkc-js:*')
    assert.equal(printed(namespaces, 'pkc-js:community'), false)
    assert.equal(printed(namespaces, 'bitsocial-seeder:votes'), true)
    assert.equal(printed(namespaces, 'bitsocial-seeder:votes:trace'), false)
  }
  finally {
    PkcLogger.enable(restore!)
  }
})

test('log: an empty DEBUG or DEBUG=0 counts as not set', () => {
  assert.equal(parseOperatorDebug(undefined), undefined)
  assert.equal(parseOperatorDebug(''), undefined)
  assert.equal(parseOperatorDebug('  '), undefined)
  assert.equal(parseOperatorDebug('0'), undefined)
  assert.equal(parseOperatorDebug(' pkc-js:* '), 'pkc-js:*')
})

test('log: a process the seeder starts gets the operator\'s DEBUG, never the seeder\'s default', () => {
  // The seeder's own default is in process.env.DEBUG by now (debug writes it there).
  assert.match(process.env.DEBUG || '', /bitsocial-seeder:\*/)
  const unset = childProcessEnv({KUBO_RPC_URL: 'http://127.0.0.1:5001'}, {debug: undefined})
  assert.equal('DEBUG' in unset, false)
  assert.equal(unset.KUBO_RPC_URL, 'http://127.0.0.1:5001')
  assert.equal(unset.PATH, process.env.PATH)
  assert.equal(childProcessEnv({}, {debug: 'pkc*'}).DEBUG, 'pkc*')
  // Without the second argument it is the DEBUG this process was started with.
  assert.equal(childProcessEnv().DEBUG, operatorDebug)
})

test('log: community tags are publicKey and name, taken from whichever identifiers are known', () => {
  const key = '12D3KooWG3XbzoVyAE6Y9vHZKF64Yuuu4TjdgQKedk14iYmTEPWu'
  assert.deepEqual(communityTags(key, undefined, key), {publicKey: key, name: undefined})
  assert.deepEqual(communityTags(undefined, undefined, 'memes.bso'), {publicKey: undefined, name: 'memes.bso'})
  assert.deepEqual(communityTags(key, 'memes.bso', 'memes.bso'), {publicKey: key, name: 'memes.bso'})

  PkcLogger.enable(buildDebugNamespaces(undefined))
  const captured = captureRoot(rootLogger)
  try {
    log.communities.child({tags: {...communityTags(key, 'memes.bso'), cid: 'bafy'}})('pinned in 1s')
    log.communities.child({tags: communityTags('memes.bso')}).error('pubsub subscribe error: boom')
  }
  finally {
    captured.stop()
  }
  assert.deepEqual(captured.entries.map(({level, namespace, msg, tags}) => ({level, namespace, msg, tags: {...tags}})), [
    {level: 'log', namespace: 'bitsocial-seeder:communities', msg: 'pinned in 1s', tags: {publicKey: key, name: 'memes.bso', cid: 'bafy'}},
    {level: 'error', namespace: 'bitsocial-seeder:communities', msg: 'pubsub subscribe error: boom', tags: {name: 'memes.bso'}}
  ])
})

// Every seeder line goes through pkc-logger, so it has a namespace and can carry tags. The
// bundled daemon's output is relayed with process.stdout.write, which this does not match.
test('log: start.ts and lib/ never print through console', () => {
  const root = path.join(import.meta.dirname, '..')
  const sources = ['start.ts', ...fs.readdirSync(path.join(root, 'lib'), {recursive: true})
    .map(file => path.join('lib', String(file)))
    .filter(file => file.endsWith('.ts'))]
  assert.ok(sources.length > 15, 'expected to find the lib sources')
  const offenders = sources.flatMap(file => fs.readFileSync(path.join(root, file), 'utf8').split('\n')
    .map((line, index) => ({line, where: `${file}:${index + 1}`}))
    .filter(({line}) => /\bconsole\s*[.[]/.test(line) || /=\s*console\b/.test(line))
    .map(({where, line}) => `${where}: ${line.trim()}`))
  assert.deepEqual(offenders, [])
})
