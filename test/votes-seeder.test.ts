import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {CID} from 'multiformats/cid'
import {sha256} from 'multiformats/hashes/sha2'
import {FsBlockstore} from 'blockstore-fs'
import {PubsubVoter} from '@bitsocial/pubsub-voting'
import {captureRoot} from './helpers/capture-log.ts'
import {rootLogger} from '../lib/log.ts'

const getFreePort = () => new Promise<number>((resolve, reject) => {
  const server = net.createServer()
  server.listen(0, '127.0.0.1', () => {
    const {port} = server.address() as net.AddressInfo
    server.close(() => resolve(port))
  })
  server.once('error', reject)
})

// A Routing V1 router that has nothing: 404 on every route. The delegated routing
// client treats that as no providers, and failed announces are the library's problem
// to swallow — either way no test traffic leaves the machine.
const fakeRouter = http.createServer((request, response) => {
  response.statusCode = 404
  response.end()
})

// Same two-contest manifest shape as votes.test.ts (5chan-directory-criteria.jsonc).
const manifestWithContests = (contests: string) => `{
  "name": "test directory",
  "defaults": {
    "voteSchema": {"min": 1, "max": 1},
    "maxVotesPerAddress": 1,
    "bucketChainId": 8453,
    "blocksPerBucket": 43200,
    "voteExpiryBuckets": 30,
    "gate": {"rule": {"type": "erc5192-min-balance", "contract": "0x13d41d6B8EA5C86096bb7a94C3557FCF184491b9", "min": 1}},
    "weight": {"type": "constant", "value": 1},
    "requires": {
      "rules": ["erc5192-min-balance", "constant"]
    }
  },
  "contests": [${contests}]
}`

// The votes seeder module reads the config (env) at import time, so everything —
// manifest path, temp state dirs, listen ports, and closed ports for the chain RPC,
// ETH resolvers, and the daemon Kubo (so nothing dials out) — is set before the
// dynamic import below.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitsocial-seeder-votes-seeder-'))
const manifestPath = path.join(tmpDir, 'directory-criteria.jsonc')
const routerPort = await getFreePort()
await new Promise<void>(resolve => fakeRouter.listen(routerPort, '127.0.0.1', () => resolve()))
const [tcpPort, wsPort, closedChainPort, closedEthPort, closedKuboPort] = await Promise.all([
  getFreePort(), getFreePort(), getFreePort(), getFreePort(), getFreePort()
])
process.env.VOTES_MANIFEST_SOURCES = manifestPath
process.env.VOTES_HTTP_ROUTER_URLS = `http://127.0.0.1:${routerPort}`
process.env.VOTES_LIBP2P_HOST = '127.0.0.1'
process.env.VOTES_LIBP2P_TCP_PORT = String(tcpPort)
process.env.VOTES_LIBP2P_WS_PORT = String(wsPort)
process.env.VOTES_CHAIN_RPC_URLS = JSON.stringify({base: [`http://127.0.0.1:${closedChainPort}`]})
process.env.VOTES_ETH_RPC_URLS = `http://127.0.0.1:${closedEthPort}`
process.env.VOTES_PEER_KEY_PATH = path.join(tmpDir, 'votes-peer.key')
process.env.VOTES_BLOCKSTORE_PATH = path.join(tmpDir, 'votes-blockstore')
process.env.VOTES_BLOCKSTORE_GC_GRACE_MS = '1'
process.env.VOTES_DATASTORE_PATH = path.join(tmpDir, 'votes-datastore')
process.env.VOTES_DATA_PATH = path.join(tmpDir, 'votes-cache')
process.env.KUBO_RPC_URL = `http://127.0.0.1:${closedKuboPort}/api/v0`

// Seed an old unused block before the seeder opens its dedicated store.
const unusedBytes = new TextEncoder().encode('obsolete checkpoint')
const unusedCid = CID.createV1(0x71, await sha256.digest(unusedBytes))
const stored = new FsBlockstore(process.env.VOTES_BLOCKSTORE_PATH)
await stored.open()
await stored.put(unusedCid, unusedBytes)
await stored.close()
const {votesTick, destroyVotesSeeder} = await import('../lib/votes/seeder.ts')

// The seeder's own root: every line of the votes half, as "namespace [tags] message".
const captured = captureRoot(rootLogger)
const logs = {
  get lines() {
    return captured.entries.map(entry => {
      const tags = Object.entries(entry.tags).map(([key, value]) => `${key}=${value}`).join(', ')
      return `${entry.namespace}${tags ? ` [${tags}]` : ''} ${entry.msg}`
    })
  },
  some(predicate: (line: string) => boolean) { return this.lines.some(predicate) },
  join(separator: string) { return this.lines.join(separator) },
  clear() { captured.entries.length = 0 }
}

test.after(async () => {
  captured.stop()
  await destroyVotesSeeder()
  await new Promise<void>(resolve => {
    fakeRouter.closeAllConnections()
    fakeRouter.close(() => resolve())
  })
  fs.rmSync(tmpDir, {recursive: true, force: true})
})

test('votesTick reconciles contests against the manifests', {timeout: 300_000}, async () => {
  // No manifest file yet: the tick reports nothing derived and must NOT start the
  // embedded node.
  await votesTick()
  assert.ok(logs.some(line => line.includes('no votes contests derived yet')), logs.join('\n'))
  assert.ok(!logs.some(line => line.includes('node started')), 'the node must not start without contests')

  // The manifest appears with two contests: the tick starts the node and joins both.
  fs.writeFileSync(manifestPath, manifestWithContests(`
    {"contestId": "a", "name": "/a/ - Anime"},
    {"contestId": "q", "name": "/q/ - Feedback"}
  `))
  await votesTick()
  assert.ok(logs.some(line => line.includes('bitsocial-seeder:votes node started, peer ')), logs.join('\n'))
  assert.ok(logs.some(line => line.includes('seeding 2 votes contests')), logs.join('\n'))
  const hasRetentionApi = typeof (PubsubVoter.prototype as {retainsBlock?: unknown}).retainsBlock === 'function'
  if (!hasRetentionApi) assert.ok(logs.some(line => line.includes('GC unavailable')), logs.join('\n'))


  // A contest dropped from the manifest is left on the next tick.
  logs.clear()
  fs.writeFileSync(manifestPath, manifestWithContests(`{"contestId": "a", "name": "/a/ - Anime"}`))
  await votesTick()
  assert.ok(logs.some(line => line.includes('bitsocial-seeder:votes [contestId=q] left (dropped from manifest)')), logs.join('\n'))
  assert.ok(logs.some(line => line.includes('seeding 1 votes contests')), logs.join('\n'))

  // Continue sweeping once the last contest has left, so its blocks can age out.
  fs.rmSync(manifestPath)
  fs.mkdirSync(manifestPath) // an empty manifest directory successfully derives zero contests
  await votesTick()
  logs.clear()
  await votesTick()
  assert.ok(logs.some(line => line.includes('seeding 0 votes contests')), logs.join('\n'))
  assert.equal(await stored.has(unusedCid), !hasRetentionApi,
    'GC must remove unused blocks with the library API and preserve them on older installs')


})

test('destroyVotesSeeder stops the voter and the embedded node', {timeout: 60_000}, async () => {
  await destroyVotesSeeder()
  // The votes listen port is released once the node is stopped.
  const portFree = await new Promise<boolean>(resolve => {
    const probe = net.createServer()
    probe.once('error', () => resolve(false))
    probe.listen(tcpPort, '127.0.0.1', () => probe.close(() => resolve(true)))
  })
  assert.equal(portFree, true, 'expected the votes tcp port to be released')
})
