import 'dotenv/config'

export const parseMaxCommunities = (value?: string) => {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return 10
  if (normalized === 'unlimited') return undefined
  const cap = Number(normalized)
  if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(cap)) {
    throw new Error('MAX_COMMUNITIES must be a non-negative integer or "unlimited"')
  }
  return cap
}

const blockstoreGcGraceMs = Number(process.env.VOTES_BLOCKSTORE_GC_GRACE_MS || 24 * 60 * 60 * 1000)
if (!Number.isSafeInteger(blockstoreGcGraceMs) || blockstoreGcGraceMs < 0) {
  throw new Error('VOTES_BLOCKSTORE_GC_GRACE_MS must be a non-negative integer (0 disables GC)')
}

// A whole number of at least 1, or the default when the variable is unset or empty.
export const parsePositiveInteger = (name: string, value: string | undefined, defaultValue: number) => {
  const normalized = value?.trim()
  if (!normalized) return defaultValue
  const parsed = Number(normalized)
  if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer`)
  }
  return parsed
}

export const defaultCommunityListSources = [
  'https://api.github.com/repos/bitsocialnet/lists/contents/5chan-directories?ref=master',
  'https://api.github.com/repos/bitsocialnet/lists/contents/seedit-directories?ref=master'
]
// The published 5chan directory manifest. Seeding votes is on by default: a directory
// contest is only as live as the seeders holding its checkpoint, and a network of
// community seeders that all opted out of votes leaves cold-joining browser voters with
// nobody to pull from.
export const defaultVotesManifestSources = [
  'https://raw.githubusercontent.com/bitsocialnet/lists/master/5chan-directory-criteria.jsonc'
]
// The delegated Routing V1 HTTP routers pkc-js clients query by default (pkc-js schema.ts
// httpRoutersOptions — keep in sync); the votes library's built-in announcer
// (PubsubVoterOptions.httpRouterUrls) announces the embedded libp2p peer to the same set
// so voters' findProviders() can find it.
const defaultVotesHttpRouterUrls = 'https://peers.pleb.bot,https://routing.lol,https://routerofbitsocial.xyz,https://bsotracker.online'
// An unset or empty env var falls through to the defaults below, so "I want zero sources"
// needs a spelling of its own: `none` (case-insensitive). COMMUNITY_LIST_SOURCES=none is a
// votes-only seeder, VOTES_MANIFEST_SOURCES=none a communities-only one.
export const parseSourceList = (value = '') => value.trim().toLowerCase() === 'none'
  ? []
  : value
    .split(',')
    .map(source => source.trim())
    .filter(Boolean)

export default {
  seeding: {
    // JSON URLs, local JSON files, or directories of JSON files to monitor.
    // The defaults poll the official 5chan and Seedit directory candidate
    // folders, so additions and list changes do not require a seeder release.
    communityListSources: parseSourceList(process.env.COMMUNITY_LIST_SOURCES || defaultCommunityListSources.join(',')),
    // Operator-specific JSON URLs, local JSON files, or directories to add on
    // top of the public list sources. Extras are not capped by MAX_COMMUNITIES.
    communityExtraListSources: parseSourceList(process.env.COMMUNITY_EXTRA_LIST_SOURCES || ''),
    discoverIntervalMs: Number(process.env.DISCOVER_INTERVAL_MS || 10 * 60 * 1000),
    maxCommunities: parseMaxCommunities(process.env.MAX_COMMUNITIES),
    pinConcurrency: Number(process.env.PIN_CONCURRENCY || 2),
    pubsubRoutingProvideIntervalMs: Number(process.env.PUBSUB_ROUTING_PROVIDE_INTERVAL_MS || 6 * 60 * 60 * 1000),
  },
  votes: {
    // JSONC/JSON directory-manifest URLs, local files, or directories of manifest files
    // ({ defaults, contests } shape, e.g. 5chan-directory-criteria.jsonc). Defaults to the
    // published 5chan directory manifest; VOTES_MANIFEST_SOURCES=none disables votes seeding.
    manifestSources: parseSourceList(process.env.VOTES_MANIFEST_SOURCES || defaultVotesManifestSources.join(',')),
    // Routing V1 HTTP routers to announce the votes peer to (and to look up other peers
    // through). Passed to the library's built-in announcer (hourly + debounced on checkpoint
    // changes; announces criteria CIDs, checkpoint roots, and chunk CIDs). Defaults to the
    // routers pkc-js clients query.
    httpRouterUrls: parseSourceList(process.env.VOTES_HTTP_ROUTER_URLS || defaultVotesHttpRouterUrls),
    // Listen host/ports for the embedded votes libp2p node. Listening on 0.0.0.0 makes
    // libp2p expand to the machine's interface addrs, so a host with a public interface IP
    // announces it without further config.
    listenHost: process.env.VOTES_LIBP2P_HOST || '0.0.0.0',
    tcpPort: Number(process.env.VOTES_LIBP2P_TCP_PORT || 6742),
    wsPort: Number(process.env.VOTES_LIBP2P_WS_PORT || 6743),
    reconcileIntervalMs: Number(process.env.VOTES_RECONCILE_INTERVAL_MS || 10 * 60 * 1000),
    // Per-chain RPC override, JSON keyed by chain id: {"8453": ["https://my-base-rpc"]}.
    // RPC endpoints are the client's own setting (deliberately NOT in the criteria document —
    // swapping endpoints must not fork topics); chains without an override use the viem
    // chain's default public RPC. Pre-0.5.0 configs keyed this by ticker ("base", "eth"),
    // back when the criteria carried one; lib/votes/chains.ts still accepts those spellings.
    chainRpcUrls: JSON.parse(process.env.VOTES_CHAIN_RPC_URLS || '{}'),
    // ETH mainnet RPC URL(s), used everywhere ETH mainnet is needed: .bso community-name
    // resolution (one BsoResolver per URL — votes carry community names, and a bundle whose
    // name cannot be verified is never counted) and the default endpoints for eth-gated
    // contest verification (an explicit VOTES_CHAIN_RPC_URLS "eth" entry still wins there).
    // Empty = the same six-RPC default list bitsocial-cli gives pkc-js.
    ethRpcUrls: parseSourceList(process.env.VOTES_ETH_RPC_URLS || ''),
    // The embedded node's persistent peer identity (announced to the routers; the AutoTLS
    // domain embeds it). The keychain password guarding the certificate key lives next to
    // it as votes-keychain.pass.
    peerKeyPath: process.env.VOTES_PEER_KEY_PATH || 'votes-peer.key',
    // The embedded Helia node's on-disk blockstore (verified bundle blocks + checkpoint
    // chunks, served over the votes network's bitswap).
    blockstorePath: process.env.VOTES_BLOCKSTORE_PATH || 'votes-blockstore',
    // Zero disables GC. Blocks must stay unused/unreferenced for this grace period.
    blockstoreGcGraceMs,
    // The embedded libp2p node's datastore (AutoTLS certificate + keychain persist here,
    // so restarts don't re-run ACME).
    datastorePath: process.env.VOTES_DATASTORE_PATH || 'votes-datastore',
    // The votes library's persistent state: gate-result and name-resolution caches, plus
    // each contest's checkpoint snapshot (checkpoints.db) — what keeps the tally across
    // restarts. Unset = the library default, {cwd}/.bitsocial-pubsub-voting.
    dataPath: process.env.VOTES_DATA_PATH,
    // libp2p-fetch stream cap: the default 32 inbound streams strands a directory-sized
    // cold join (63 concurrent checkpoint pulls) — raise it on a public seeder.
    fetchMaxStreams: Number(process.env.VOTES_FETCH_MAX_STREAMS || 256),
    // How many peers may be connected to the votes node at once. Every open 5chan tab is one,
    // and past the limit new visitors are refused without a log line. 300 is libp2p's own
    // default and close to what one CPU core carried in production (220 peers used about 80%
    // of it), so raise it only where the seeder's core has room.
    maxConnections: parsePositiveInteger('VOTES_MAX_CONNECTIONS', process.env.VOTES_MAX_CONNECTIONS, 300),
    // How many contests cold-join concurrently on reconcile.
    updateConcurrency: Number(process.env.VOTES_UPDATE_CONCURRENCY || 8),
    // How much memory gossipsub may spend remembering ONE peer's topic subscriptions. Each
    // topic costs its string length plus about 1 KiB, and subscriptions past the budget are
    // ignored without an error: this node then never publishes to that peer on those topics.
    // gossipsub's own default is 1 MiB (about 1,000 topics per peer); a seeder meets peers
    // that follow far more, so the default here is 8 MiB (about 8,000 topics per peer), the
    // value pkc-js uses for its clients. Not higher by default: the node is public, peer ids
    // are free, and every connected peer may fill its budget, so the budget times the number
    // of connections has to stay well under the heap cap.
    // It is an upper bound per connected peer, not memory reserved up front.
    pubsubMaxTopicBytesPerPeer: parsePositiveInteger('VOTES_PUBSUB_MAX_TOPIC_BYTES_PER_PEER', process.env.VOTES_PUBSUB_MAX_TOPIC_BYTES_PER_PEER, 8 * 1024 * 1024),
    // How many subscriptions one inbound gossipsub message may carry. A peer announces all
    // its topics in a single message on connect, and gossipsub drops the WHOLE message past
    // this limit (default 5,000), so such a peer is known for none of its topics whatever
    // the byte budget above is. Kept in step with that budget: 8,000.
    pubsubMaxSubscriptionsPerRpc: parsePositiveInteger('VOTES_PUBSUB_MAX_SUBSCRIPTIONS_PER_RPC', process.env.VOTES_PUBSUB_MAX_SUBSCRIPTIONS_PER_RPC, 8_000)
  },
  updateCheck: {
    enabled: process.env.SEEDER_UPDATE_CHECK_ENABLED !== 'false',
    intervalMs: Number(process.env.SEEDER_UPDATE_CHECK_INTERVAL_MS || 24 * 60 * 60 * 1000),
    timeoutMs: Number(process.env.SEEDER_UPDATE_CHECK_TIMEOUT_MS || 5000)
  },
  seederState: {
    path: process.env.SEEDER_STATE_PATH || 'seederState.json',
    writeFile: process.env.SEEDER_STATE_WRITE_FILE !== 'false'
  },
  db: {
    path: process.env.SEEDER_DB_PATH || 'seeder.db'
  },
  daemon: {
    autostart: process.env.SEEDER_DAEMON_AUTOSTART !== 'false',
    dataPath: process.env.SEEDER_DAEMON_DATA_PATH,
    logPath: process.env.SEEDER_DAEMON_LOG_PATH,
    readyTimeoutMs: Number(process.env.SEEDER_DAEMON_READY_TIMEOUT_MS || 2 * 60 * 1000),
    readyStableMs: Number(process.env.SEEDER_DAEMON_READY_STABLE_MS || 2500),
    // Run `bitsocial reachability setup --non-interactive` against the bundled daemon on
    // every start, so browsers can reach this seeder without the operator running anything.
    // Setup keeps kubo's AutoTLS address and tries to add a Let's Encrypt certificate for the
    // machine's IP on TCP 443, WebTransport on UDP 443 and UPnP port forwards; running it
    // accepts the Let's Encrypt Subscriber Agreement. Off unless set: docker-compose.yml
    // turns it on, an npm install leaves the choice to the operator.
    reachabilitySetup: ['true', '1'].includes((process.env.SEEDER_REACHABILITY_SETUP || '').trim().toLowerCase()),
    reachabilitySetupTimeoutMs: Number(process.env.SEEDER_REACHABILITY_SETUP_TIMEOUT_MS || 10 * 60 * 1000),
    // `bitsocial reachability status` is read after this delay, then every "unsettled"
    // interval while the answer is still unknown, then every interval; it is logged on change.
    reachabilityStatusFirstDelayMs: 2 * 60 * 1000,
    reachabilityStatusUnsettledIntervalMs: 5 * 60 * 1000,
    reachabilityStatusIntervalMs: 60 * 60 * 1000
  },
  pkcRpcUrl: process.env.PKC_RPC_URL || 'ws://127.0.0.1:9138',
  kuboRpcUrl: process.env.KUBO_RPC_URL || 'http://127.0.0.1:50019/api/v0',
  pubsubKuboRpcUrl: process.env.PUBSUB_KUBO_RPC_URL || process.env.KUBO_RPC_URL || 'http://127.0.0.1:50019/api/v0',
  ipfsGatewayUrl: process.env.IPFS_GATEWAY_URL || 'http://127.0.0.1:6473'
}
