import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {createLibp2p} from 'libp2p'
import {webSockets} from '@libp2p/websockets'
import {noise} from '@chainsafe/libp2p-noise'
import {yamux} from '@chainsafe/libp2p-yamux'
import {multiaddr} from '@multiformats/multiaddr'
import config, {parsePositiveInteger} from '../config.ts'
import {captureLog} from './helpers/capture-log.ts'
import {confirmKuboPublicAddrs, createVotesNode, GOSSIPSUB_DEFAULT_DECODE_RPC_LIMITS, gossipsubSubscriptionLimits, kuboPublicIp4s} from '../lib/votes/node.ts'

const getFreePort = () => new Promise<number>((resolve, reject) => {
  const server = net.createServer()
  server.listen(0, '127.0.0.1', () => {
    const {port} = server.address() as net.AddressInfo
    server.close(() => resolve(port))
  })
  server.once('error', reject)
})

// The shape of Kubo's /api/v0/id addresses: a mix of loopback, LAN, and public addrs, with
// the public one repeated under a second transport.
const KUBO_ADDRESSES = [
  '/ip4/127.0.0.1/tcp/4001',
  '/ip4/192.168.1.5/tcp/4001',
  '/ip4/172.31.0.1/tcp/4001',
  '/ip4/203.0.113.7/tcp/4001',
  '/ip4/203.0.113.7/udp/4001/quic-v1'
]

// Match multiaddr components WHOLE, never as substrings. `addr.includes('/tcp/4001')` also
// matches an ephemeral /tcp/40015/ws — and 40010-40019 sits inside Linux's default ephemeral
// range (32768-60999), so roughly one run in 1400 drew such a port for tcpPort or wsPort and
// failed the borrow assertion below against the node's OWN listen addr. That is what CI run
// 32099405624 hit, on wsPort 40015; it is a prefix collision, not a timing race.
const componentsOf = (addr: string) => addr.split('/')
const hasPort = (addr: string, port: number) => {
  const parts = componentsOf(addr)
  return parts.some((part, i) => parts[i - 1] === 'tcp' && part === String(port))
}
const hasIp = (addr: string, ip: string) => {
  const parts = componentsOf(addr)
  return parts.some((part, i) => parts[i - 1] === 'ip4' && part === ip)
}

const votesConfigFor = (dataDir: string, tcpPort: number, wsPort: number) => ({
  listenHost: '127.0.0.1',
  tcpPort,
  wsPort,
  httpRouterUrls: [],
  fetchMaxStreams: 64,
  maxConnections: 300,
  pubsubMaxTopicBytesPerPeer: 8 * 1024 * 1024,
  pubsubMaxSubscriptionsPerRpc: 8000,
  peerKeyPath: path.join(dataDir, 'votes-peer.key'),
  blockstorePath: path.join(dataDir, 'votes-blockstore'),
  datastorePath: path.join(dataDir, 'votes-datastore')
})

test('kuboPublicIp4s keeps only public IPv4s, deduplicated', () => {
  assert.deepEqual(kuboPublicIp4s(KUBO_ADDRESSES), ['203.0.113.7'])
  assert.deepEqual(kuboPublicIp4s([]), [])
  // CGNAT (100.64/10) and link-local are not borrowable public addresses.
  assert.deepEqual(kuboPublicIp4s(['/ip4/100.64.1.1/tcp/4001', '/ip4/169.254.1.1/tcp/4001']), [])
  // Real Kubo returns Multiaddr objects, not strings.
  assert.deepEqual(kuboPublicIp4s([{toString: () => '/ip4/198.51.100.9/tcp/4001'}]), ['198.51.100.9'])
})

test('createVotesNode persists its identity and can borrow the daemon Kubo public IPs', {timeout: 120_000}, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitsocial-seeder-votes-node-'))

  let firstPeerId: string
  const [tcpPort, wsPort] = await Promise.all([getFreePort(), getFreePort()])
  const votesConfig = votesConfigFor(dataDir, tcpPort, wsPort)
  // A peer record written by an earlier version.
  const oldPeers = path.join(votesConfig.datastorePath, 'peers')
  fs.mkdirSync(oldPeers, {recursive: true})
  fs.writeFileSync(path.join(oldPeers, 'old.data'), 'old')
  const helia = await createVotesNode({votesConfig, log: captureLog().log})
  try {
    firstPeerId = helia.libp2p.peerId.toString()
    assert.equal(fs.existsSync(oldPeers), false)

    // The persistent identity files exist and are private to the operator.
    const keyStat = fs.statSync(path.join(dataDir, 'votes-peer.key'))
    assert.equal(keyStat.mode & 0o777, 0o600)
    const passStat = fs.statSync(path.join(dataDir, 'votes-keychain.pass'))
    assert.equal(passStat.mode & 0o777, 0o600)

    // Listens on the configured TCP and websocket ports.
    const addrs: string[] = helia.libp2p.getMultiaddrs().map(String)
    assert.ok(addrs.some(addr => addr.includes(`/ip4/127.0.0.1/tcp/${tcpPort}/p2p/`)), `missing tcp listen addr in ${addrs.join(' ')}`)
    assert.ok(addrs.some(addr => addr.includes(`/tcp/${wsPort}/ws`)), `missing ws listen addr in ${addrs.join(' ')}`)

    // No Kubo has been polled yet, so nothing public is announced: the node is not created
    // with a static appendAnnounce anymore, the borrow happens on the seeder's Kubo poll.
    assert.ok(
      !addrs.some(addr => addr.includes('203.0.113.7')),
      `must not announce a borrowed IP before any Kubo poll: ${addrs.join(' ')}`
    )

    // The borrow puts Kubo's public IP on OUR ports into getMultiaddrs() — which is what the
    // votes library's router announcer and AutoTLS both read.
    const confirmed = confirmKuboPublicAddrs({
      helia,
      kuboAddresses: KUBO_ADDRESSES,
      votesConfig,
      ttlMs: 15 * 60_000
    })
    assert.deepEqual(confirmed, [`/ip4/203.0.113.7/tcp/${tcpPort}`, `/ip4/203.0.113.7/tcp/${wsPort}/ws`])

    const borrowed: string[] = helia.libp2p.getMultiaddrs().map(String)
    assert.ok(
      borrowed.some(addr => addr.startsWith(`/ip4/203.0.113.7/tcp/${tcpPort}/p2p/`)),
      `missing the borrowed tcp addr in ${borrowed.join(' ')}`
    )
    assert.ok(
      borrowed.some(addr => addr.startsWith(`/ip4/203.0.113.7/tcp/${wsPort}/ws/p2p/`)),
      `missing the borrowed ws addr in ${borrowed.join(' ')}`
    )
    // Kubo's own ports are never announced as ours, and its private addrs never leak.
    assert.ok(
      !borrowed.some(addr => hasPort(addr, 4001) || hasIp(addr, '192.168.1.5') || hasIp(addr, '172.31.0.1')),
      `borrowed the wrong addrs: ${borrowed.join(' ')}`
    )

    // Repeating the poll is idempotent (it re-arms the TTL, it does not accumulate addrs).
    confirmKuboPublicAddrs({helia, kuboAddresses: KUBO_ADDRESSES, votesConfig, ttlMs: 15 * 60_000})
    assert.deepEqual(helia.libp2p.getMultiaddrs().map(String).sort(), borrowed.sort())

    // A Kubo that reports no public addr (down, or only private interfaces) confirms nothing.
    assert.deepEqual(
      confirmKuboPublicAddrs({helia, kuboAddresses: [], votesConfig, ttlMs: 15 * 60_000}),
      []
    )

    // The services the votes library depends on are wired in.
    assert.ok(helia.libp2p.services.pubsub, 'gossipsub service missing')
    assert.ok(helia.libp2p.services.fetch, 'libp2p-fetch service missing')

    // The per-peer subscription limits reach the running gossipsub instance.
    assert.equal(helia.libp2p.services.pubsub.maxTopicBytesPerPeer, 8 * 1024 * 1024)
    assert.deepEqual(helia.libp2p.services.pubsub.decodeRpcLimits, {
      ...GOSSIPSUB_DEFAULT_DECODE_RPC_LIMITS,
      maxSubscriptions: 8000
    })
  }
  finally {
    await helia.stop()
  }

  // A restart reuses the same peer identity, so the provider records and the AutoTLS domain
  // stay valid.
  const [tcpPort2, wsPort2] = await Promise.all([getFreePort(), getFreePort()])
  const restarted = await createVotesNode({
    votesConfig: votesConfigFor(dataDir, tcpPort2, wsPort2),
    log: captureLog().log
  })
  try {
    assert.equal(restarted.libp2p.peerId.toString(), firstPeerId)
  }
  finally {
    await restarted.stop()
    fs.rmSync(dataDir, {recursive: true, force: true})
  }
})

test('gossipsub subscription limits: the copied decode defaults match the installed gossipsub', async () => {
  // decodeRpc.js is not in the package's exports, so load it by path next to the entry point.
  const entry = createRequire(import.meta.url).resolve('@libp2p/gossipsub')
  const {defaultDecodeRpcLimits} = await import(pathToFileURL(path.join(path.dirname(entry), 'message', 'decodeRpc.js')).href)
  assert.deepEqual(GOSSIPSUB_DEFAULT_DECODE_RPC_LIMITS, defaultDecodeRpcLimits)
})

test('gossipsub subscription limits: raises both limits and keeps the other decode limits', () => {
  assert.deepEqual(gossipsubSubscriptionLimits({pubsubMaxTopicBytesPerPeer: 16 * 1024 * 1024, pubsubMaxSubscriptionsPerRpc: 16_000}), {
    maxTopicBytesPerPeer: 16 * 1024 * 1024,
    decodeRpcLimits: {...GOSSIPSUB_DEFAULT_DECODE_RPC_LIMITS, maxSubscriptions: 16_000}
  })
  // Unset values leave gossipsub's own defaults in place.
  assert.deepEqual(gossipsubSubscriptionLimits({}), {decodeRpcLimits: GOSSIPSUB_DEFAULT_DECODE_RPC_LIMITS})
})

test('gossipsub subscription limits: config defaults to 8 MiB and 8,000 and rejects bad values', () => {
  if (!process.env.VOTES_PUBSUB_MAX_TOPIC_BYTES_PER_PEER) assert.equal(config.votes.pubsubMaxTopicBytesPerPeer, 8 * 1024 * 1024)
  if (!process.env.VOTES_PUBSUB_MAX_SUBSCRIPTIONS_PER_RPC) assert.equal(config.votes.pubsubMaxSubscriptionsPerRpc, 8_000)
  // Compose forwards unset host variables as empty strings, which must mean "the default".
  for (const value of [undefined, '', '  ']) assert.equal(parsePositiveInteger('X', value, 7), 7)
  assert.equal(parsePositiveInteger('X', ' 1048576 ', 7), 1048576)
  for (const value of ['0', '-1', '1.5', '1e6', '64MiB', 'NaN', '9007199254740992']) {
    assert.throws(() => parsePositiveInteger('VOTES_X', value, 7), /VOTES_X must be a positive integer/)
  }
})

// A browser that vanishes is dropped with abort(). @libp2p/websockets before 10.1.28 then left
// the socket open for good, and a busy seeder collected hundreds of them.
test('createVotesNode closes the socket of a connection it aborts', {timeout: 60_000}, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitsocial-seeder-votes-abort-'))
  const [tcpPort, wsPort] = await Promise.all([getFreePort(), getFreePort()])
  const helia = await createVotesNode({votesConfig: votesConfigFor(dataDir, tcpPort, wsPort), log: captureLog().log})
  const client = await createLibp2p({transports: [webSockets()], connectionEncrypters: [noise()], streamMuxers: [yamux()]})
  try {
    const opened = new Promise<any>(resolve => helia.libp2p.addEventListener('connection:open', ({detail}: any) => {
      if (detail.remotePeer.equals(client.peerId)) resolve(detail)
    }))
    await client.dial(multiaddr(`/ip4/127.0.0.1/tcp/${wsPort}/ws`))
    const connection = await opened
    const closed = new Promise(resolve => client.addEventListener('connection:close', resolve, {once: true}))
    connection.abort(new Error('the peer stopped answering'))
    await Promise.race([closed, new Promise((_, reject) => setTimeout(() => reject(new Error('the socket stayed open')), 5_000).unref())])
  }
  finally {
    await client.stop()
    await helia.stop()
    fs.rmSync(dataDir, {recursive: true, force: true})
  }
})
