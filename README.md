# bitsocial-seeder

Seeds Bitsocial community first pages, post-update CIDs, pubsub topic routing CIDs, and pubsub topics through a `bitsocial daemon`.

It also seeds [directory vote contests](#seed-pubsub-votes-directory-contests), which needs no daemon at all.

For community seeding it reuses an already-running Kubo and PKC RPC when one is available. If it cannot find a local daemon, it starts the bundled `@bitsocial/bitsocial-cli` daemon automatically and seeds through that node. A [votes-only seeder](#run-a-votes-only-seeder) never requires or starts one.

## Is this the only way to seed?

No — and for most users it is not the recommended way. Bitsocial desktop apps such as the 5chan Electron app already seed automatically while they are running. If many users keep an app open, the network is well served without anyone running a dedicated seeder. **The apps are the load-bearing seeders of the protocol; this repo is supplemental.**

`bitsocial-seeder` exists for operators who want to contribute consistent 24/7 seeding capacity from a VPS or a spare machine — for example, running closer to popular communities to lower fetch latency, or keeping data available during quiet periods when few app users are online. It is helpful but not required.

A publicly reachable seeder also serves a role the apps usually cannot: it makes communities hosted behind NAT loadable from browsers. Most desktop nodes sit behind home routers, carrier-grade NAT, or mobile hotspots without port forwarding, so their Kubo announces only relayed (`/p2p-circuit`) addresses. A browser node cannot hole-punch to such a node (Kubo has no WebRTC private-to-private transport), and a relayed connection is too limited to serve pages, so a community whose only provider is its owner's NATed node never loads on web clients such as 5chan.app (see [pkc-js#369](https://github.com/pkcprotocol/pkc-js/issues/369)). A seeder on a public IP pins the community's record, pages and post updates and joins its pubsub topic, giving browsers a dialable peer to fetch from.

The seeder runs in production for Bitsocial's own communities. Releases are frequent, and until 1.0 a minor version can change internals or configuration, so read the release notes before upgrading. Please file an issue if you hit anything.

## Posting to communities hosted behind NAT

Browsers cannot dial a community owner behind NAT (see [pkc-js#369](https://github.com/pkcprotocol/pkc-js/issues/369)). A publicly reachable seeder fixes both directions, not just reads: besides pinning the community's pages, the seeder's Kubo joins every seeded community's pubsub topic, so once the NAT-hosted owner node is connected to the seeder, gossipsub forwards the whole challenge exchange (challenge request, challenge, answer, verification) browser → seeder → owner and back. Nobody can dial the owner, but it finds the seeder on its own: Kubo's pubsub peer discovery looks up each joined topic's `floodsub:<topic>` routing CID through its content routers, the seeder provides exactly those CIDs to the same HTTP routers, and the owner dials out to the address it gets back. Browsers find the seeder the same way. No relay role or extra configuration is needed on either side.

This is covered by `test/nat-owner-publish-e2e.test.ts`, which hosts a community on a loopback-only Kubo forced to private reachability with no bootstrap peers, seeds it from a second daemon, and gives both only an HTTP router that learns providers from what the nodes themselves announce. It checks that the owner finds and dials the seeder through the router (about a minute after the seeder starts seeding), publishes a post from a pkc-js libp2p-js client that can only reach the seeder, and confirms the same publish fails once the seeder is stopped.

## Setup

The fastest path is Docker Compose. Recommended for unattended VPS seeders — it gives you a predictable service wrapper, simpler updates, and fewer local Node/native dependency surprises.

**1. Clone and start the container:**

```sh
git clone https://github.com/bitsocialnet/bitsocial-seeder.git
cd bitsocial-seeder
docker compose up -d
```

**2. Watch the logs to confirm it's seeding:**

```sh
docker compose logs -f
```

Within a couple of minutes you should see lines like:

```
2026-11-30T17:49:15.111Z bitsocial-seeder:discover discovered N communities to seed
2026-11-30T17:49:15.630Z bitsocial-seeder:communities seeding N communities
2026-11-30T17:49:21.402Z bitsocial-seeder:communities [publicKey=12D3KooW..., name=some-community.bso] updated 2 minutes ago, page cids: 0, post updates cids: 3, ...
2026-11-30T17:49:21.410Z bitsocial-seeder:communities [publicKey=12D3KooW..., name=some-community.bso, cid=bafkrei...] queueing pubsub routing provide (...)
2026-11-30T17:49:22.655Z bitsocial-seeder:communities [publicKey=12D3KooW..., name=some-community.bso, cid=Qm...] pinned in 1.2s
```

Every line starts with the part of the seeder it comes from, then the community, block or contest it is about. [Logging](#logging) explains the format and how to see more or less.

**Browsers:** the Docker setup makes the seeder reachable from browsers by itself, as long as the machine has a public IP and your provider's firewall lets the ports in. Open inbound **TCP and UDP 4001**, **TCP 80 and 443**, and **UDP 443**, on IPv4 and IPv6. If your VPS offers IPv6, configure it on the host before you start. After a few minutes the log says which it is:

```
bitsocial-seeder:reachability browsers can reach this seeder: should be able to connect over WSS (...)
```

You can ask at any time with `docker compose exec bitsocial-seeder npx bitsocial reachability status --pkcOptions.dataPath /data/bitsocial`. See [Reachability from browsers](#reachability-from-browsers) for what happens automatically, the one optional host command, and what to do when the line says browsers cannot connect.

That's it — you're seeding. The container bundles its own Bitsocial daemon (Kubo IPFS + PKC), discovers communities from the official [5chan](https://github.com/bitsocialnet/lists/tree/master/5chan-directories) and [Seedit](https://github.com/bitsocialnet/lists/tree/master/seedit-directories) directory sources, and pins their content. It re-reads both sources on the normal discovery interval, so communities added to either directory are seeded without another `bitsocial-seeder` upgrade.

It also seeds the [5chan directory votes](#seed-pubsub-votes-directory-contests) by default, so you will see votes lines alongside the community ones:

```
bitsocial-seeder:votes [contestId=5chan-dir-g-vote-test-1] joined (topic bitsocial-votes/bafyrei...)
bitsocial-seeder:votes seeding 65 votes contests
```

Votes seeding starts an embedded libp2p node that wants two open ports (`6742`/`6743`) and does a few minutes of AutoTLS setup on first run. Set `VOTES_MANIFEST_SOURCES=none` to switch it off and seed communities only.

Directory voting is still on **testnet** — the contests are gated by the `5chan Pass` ERC-721 on Base Sepolia, so seeding them costs only the node and some testnet RPC reads.

**3. (Optional) Adjust the workload on small VPSes:**

The default is 10 public communities. Lower the cap for a smaller machine, or raise it to contribute more capacity:

```sh
MAX_COMMUNITIES=5 PIN_CONCURRENCY=1 docker compose up -d
```

See [VPS Sizing](#vps-sizing) for capacity guidance.

Compose pulls `ghcr.io/bitsocialnet/bitsocial-seeder:latest` by default. To pin a specific version, edit `docker-compose.yml` and set `image: ghcr.io/bitsocialnet/bitsocial-seeder:0.6.1`.

### Run without Docker (npm)

For local testing or Node-first operators (Node.js 24.22.3+ or 26.15.1+ and npm 11 required):

```sh
npx @bitsocial/bitsocial-seeder
```

Or install globally with Node.js 24.22.3+ (or 26.15.1+) and npm 11:

```sh
npm install -g @bitsocial/bitsocial-seeder
bitsocial-seeder
```

Same environment variables as the Docker image. Reuses an already-running Bitsocial daemon when one is reachable, otherwise starts the bundled one.

Browser reachability is not set up automatically here. With the bundled daemon, start the seeder with `SEEDER_REACHABILITY_SETUP=true`; with your own daemon, run `bitsocial reachability setup` on its machine. See [Reachability from browsers](#reachability-from-browsers).

Use npm 11 for npm installs and local development. The published package includes
`npm-shrinkwrap.json` to preserve its tested security fixes;
[npm 12 no longer honors published shrinkwrap files](https://github.com/npm/cli/blob/latest/docs/lib/content/configuring-npm/package-lock-json.md#npm-shrinkwrapjson).
Docker includes the supported npm version.

### Updating

If you installed with Docker Compose, update the repository and recreate the
container with the latest image:

```sh
cd /opt/bitsocial-seeder && git pull --ff-only && docker compose pull && docker compose up -d --force-recreate
```

The `/data` Docker volume is preserved, so the seeder database and bundled
daemon data survive the update.

If you installed globally with npm, update to the latest release with:

```sh
npm install -g @bitsocial/bitsocial-seeder@latest
```

Restart the running `bitsocial-seeder` process after an npm update. Installing
the new package does not restart an existing process automatically.

### Seed a different list of communities

Override `COMMUNITY_LIST_SOURCES` with one or more comma-separated URLs or local file paths pointing at JSON files in the format `{"communities": [{"address": "...", "publicKey": "..."}]}`. See [Configuration](#configuration) for the full list of env vars.

### Add private communities to seed

Set `COMMUNITY_EXTRA_LIST_SOURCES` to add operator-specific communities without replacing the default public lists:

```sh
COMMUNITY_EXTRA_LIST_SOURCES=/data/extra-communities.json docker compose up -d
```

Example `/data/extra-communities.json`:

```json
{"communities": [{"address": "my-community.bso", "publicKey": "12D3KooW..."}]}
```

Extra sources use the same format as `COMMUNITY_LIST_SOURCES`, can be URLs, files, or directories of JSON files, and are re-read on the normal discovery interval. `MAX_COMMUNITIES` defaults to 10 and caps only the public list entries; explicitly configured extra communities are always included. If an extra entry has the same `publicKey` or address as a public entry, the extra entry wins.

Set `MAX_COMMUNITIES=unlimited` to seed every public community, or `MAX_COMMUNITIES=0` to seed only extras. Unset or empty uses 10; invalid values fail startup. When the public list exceeds the cap, communities are ranked by a hash of their identity and a random seed persisted in `SEEDER_DB_PATH`. Selection survives restarts and list reordering, while independent nodes spread coverage across the list. Copying the database also copies this selection seed. Startup waits for successful discovery before subscribing, so an older uncapped selection is not restored before the new limit applies. Subscriptions to communities removed from selection stop on the next subscription tick. The cap does not limit votes contests or reclaim previously pinned community data.

### Verify what's being seeded

The seeder's state lives in a SQLite database at `SEEDER_DB_PATH` (default `/data/seeder.db` in Docker):

```sh
docker compose exec bitsocial-seeder sqlite3 /data/seeder.db \
  'SELECT address FROM communities'
```

See [State](#state) for the schema and other tables you can query.

### Seed pubsub votes (directory contests)

The seeder seeds [`@bitsocial/pubsub-voting`](https://github.com/bitsocialnet/pubsub-voting) directory contests (e.g. 5chan's board-slot voting) **by default**, from the published 5chan manifest:

```sh
# the default — no configuration needed
VOTES_MANIFEST_SOURCES=https://raw.githubusercontent.com/bitsocialnet/lists/master/5chan-directory-criteria.jsonc
```

It is on by default because a directory contest is only as live as the seeders holding its checkpoint: browser voters cannot dial each other, so a cold-joining voter with no reachable seeder sees an empty tally. Override the variable to seed a different manifest (`{ defaults, contests }` JSONC/JSON, one derived criteria document per slot), or set it to `none` to opt out:

```sh
VOTES_MANIFEST_SOURCES=none docker compose up -d
```

With a manifest configured the seeder starts an embedded libp2p/Helia node for the votes mesh — the daemon's Kubo cannot fill this role over RPC (no topic validators, no peer scoring, no libp2p-fetch registration), so votes seeding is **Helia-only**: verified vote bundles and checkpoint chunks persist in the node's own on-disk blockstore (`VOTES_BLOCKSTORE_PATH`), and each contest's checkpoint snapshot persists under `VOTES_DATA_PATH` so a restart keeps the tally, with no Kubo involvement. The seeder then:

- joins every derived contest read-only (it never publishes a ballot, so it carries no voting identity at all) and keeps the set reconciled against the manifests every `VOTES_RECONCILE_INTERVAL_MS`,
- serves checkpoint root records over libp2p-fetch to cold-joining voters (this registration is automatic on join),
- announces its votes peer as the provider of each contest's criteria CID, checkpoint root, and chunk CIDs on the Routing V1 HTTP routers (`VOTES_HTTP_ROUTER_URLS`), which is how voters' `findProviders()` discovers it — the library's built-in announcer re-announces hourly and debounces on joins and checkpoint changes.

Browser voters can only dial **WSS** (and browsers cannot dial each other — the gossipsub mesh forms through publicly dialable seeders), so the node runs **AutoTLS** ([libp2p.direct](https://libp2p.direct)): the node learns its public address the same way the daemon's Kubo does (identify observed-addresses from the bootstrap connections, confirmed by AutoNAT dial-backs), then the ACME broker issues a real TLS certificate and the node announces a browser-dialable `/dns4/<peerid>.libp2p.direct/.../tls/ws` address — no reverse proxy, no manual multiaddr config. The certificate takes a few minutes on first run (ACME + DNS propagation) and persists in `VOTES_DATASTORE_PATH` across restarts; watch the log for `AutoTLS certificate provisioned` and the announced addrs. Open `VOTES_LIBP2P_TCP_PORT` and `VOTES_LIBP2P_WS_PORT` in the firewall.

Nothing in the votes path needs a Bitsocial daemon, but a **reachable Kubo (`KUBO_RPC_URL`) makes it faster**, and the seeder polls for one every 5 minutes rather than only at startup, so it picks up a Kubo that appears, restarts, or moves later:

- **it borrows Kubo's confirmed public IP** onto the votes ports. Behind provider NAT the machine's own interfaces carry only private addresses, and js-libp2p's AutoNAT — fed by just the four bootstrap connections — can take a long time to confirm a public one, which stalls both the router announces (private addrs are dropped) and AutoTLS (it waits for a confirmed address). Kubo, with far more peers, has usually settled this already. Look for `announcing the daemon Kubo's confirmed public IP(s)` in the log. This assumes the NAT forwards the votes ports to the same place it forwards Kubo's, which holds on 1:1 provider NAT and open-firewall hosts; if it does not, AutoNAT dial-backs revalidate the borrowed address after a few minutes and drop it.
- **it serves Kubo's browser-dialable addrs** to connected voters over the `bitsocial-seeder/peers` fetch key, so a browser can start dialing the community-content node while its votes checkpoint pull is still running (~1.4s saved on the first leaderboard). This is worth having on a votes-only seeder too: what matters is that *some* community-serving Kubo is reachable at `KUBO_RPC_URL`, not that this process is the one pinning the communities.

Both are best-effort. With no Kubo reachable the seeder logs nothing about it and votes seeding runs normally — AutoNAT just takes longer to make the node publicly announceable.

The votes peer identity persists in `VOTES_PEER_KEY_PATH` so announced provider records (and the AutoTLS domain, which embeds the peer id) stay valid across restarts — treat that key file and the `votes-keychain.pass` next to it as part of the seeder's state.

Chain verification reads each contest's gate on-chain. Since pubsub-voting 0.5.0 a contest names its chain once, as a numeric `bucketChainId` — there is no ticker in the document at all, and RPC endpoints are each client's own setting (so operators can swap endpoints without forking topics). Multiple URLs per chain are queried **in parallel** (every request races all endpoints, first success wins — a dead RPC costs nothing); ETH mainnet defaults to the same six public RPCs bitsocial-cli hardcodes for pkc-js, other chains default to their viem chain's public RPC, and a busy public seeder should point `VOTES_CHAIN_RPC_URLS` (JSON, keyed by chain id, e.g. `'{"84532":["https://my-base-sepolia-rpc"]}'` for the published 5chan manifest) at its own. Ticker keys from before 0.5.0 (`baseSepolia`, `base`, `eth`) still resolve, so an existing deployment's config keeps working across the bump; the chain id is the spelling to write new config in. Votes carry community names whose claims are verified through `.bso` resolution (an ETH mainnet read) — `VOTES_ETH_RPC_URLS` sets the ETH mainnet RPCs used for both name resolution and eth-gated contest verification (an explicit `VOTES_CHAIN_RPC_URLS` `"eth"` entry still wins for verification), defaulting to the same resolver providers bitsocial-cli gives pkc-js; a seeder whose resolvers are down counts (and therefore serves) almost nothing.

The log answers the questions production debugging asks — did a voter ever connect (`conn open`), join a topic (`topic subscribe`), pull the checkpoint (`fetch serve`, with the decoded bundle count — a root record is constant-size whether the contest is empty or not, so only the decoded `count` distinguishes "no votes" from "checkpoint didn't load"), or publish a vote (`gossip ... live vote bundle`)? These lines are all in the `bitsocial-seeder:votes` namespace, and the ones about a single contest carry a `contestId` tag (see [Logging](#logging)).

### Run a votes-only seeder

Set `COMMUNITY_LIST_SOURCES=none` to skip community seeding entirely and dedicate the machine to directory contests:

```sh
COMMUNITY_LIST_SOURCES=none docker compose up -d
```

The seeder then never runs discovery, subscribes to no community pubsub topics, and pins nothing — it boots straight into the votes workers and logs `community seeding disabled (COMMUNITY_LIST_SOURCES=none), seeding votes only (no bitsocial daemon needed)`. `none` is what distinguishes "zero sources" from "unset" (an unset or empty variable falls through to the defaults), and the same spelling works for `VOTES_MANIFEST_SOURCES` to get the mirror config: communities only, no votes. Setting *both* to `none` leaves nothing to seed, and the seeder exits with `nothing to seed`.

**A votes-only seeder never requires a Bitsocial daemon and never starts one.** Only the community half talks to a daemon (PKC RPC for community updates, Kubo for pinning and pubsub), so `COMMUNITY_LIST_SOURCES=none` is also the switch that takes the daemon out of the picture: no PKC RPC probe, no `SEEDER_DAEMON_AUTOSTART`, no bundled daemon, no `SEEDER_DAEMON_DATA_PATH` on disk. That matters on a machine where something else owns the daemon: before this, a votes-only container restarting during daemon maintenance would spawn its own bundled daemon, claim the PKC RPC port, and block the real daemon from coming back.

So on a votes-only seeder:

| variable | status |
| --- | --- |
| `COMMUNITY_LIST_SOURCES=none` | the switch |
| `KUBO_RPC_URL` | **optional, still useful** — the public-IP borrow and the browser pre-warm hint above, both best-effort and polled |
| `PKC_RPC_URL`, `IPFS_GATEWAY_URL` | unused |
| `SEEDER_DAEMON_AUTOSTART`, `SEEDER_DAEMON_DATA_PATH`, `SEEDER_DAEMON_LOG_PATH`, `SEEDER_DAEMON_READY_*`, `SEEDER_REACHABILITY_SETUP` | never consulted |
| `VOTES_*` | the configuration that matters |

Only `VOTES_LIBP2P_TCP_PORT` and `VOTES_LIBP2P_WS_PORT` need to be open inbound. Keep `network_mode: host` (the compose default on Linux) even with no daemon: it publishes those two ports *and* lets the container reach a host Kubo on `127.0.0.1`, which bridge networking would not.

If you are switching an existing seeder to votes-only, the bundled daemon's data directory is left behind and is safe to delete once nothing is seeding communities — `/data/bitsocial` and `/data/logs` inside the volume, per `SEEDER_DAEMON_DATA_PATH` / `SEEDER_DAEMON_LOG_PATH`.

## Reachability from browsers

A seeder that only other kubo nodes can dial does nothing for people using Bitsocial in a browser. Browsers cannot open plain TCP or QUIC connections. They can dial a node in two ways:

- **WebSocket Secure (WSS)**, which needs a certificate browsers trust.
- **WebTransport**, which runs over UDP and needs no certificate authority.

All of this belongs to the bundled daemon's kubo node and is managed by `bitsocial reachability` in [bitsocial-cli](https://github.com/bitsocialnet/bitsocial-cli/blob/master/docs/reachability.md). The seeder does not issue certificates or edit the kubo config itself. It runs that command for you and reports the result in its log.

### What you get, and what each part needs

| Address | How it works | Needs |
|---|---|---|
| WSS through **AutoTLS** | kubo gets a certificate for a name under `libp2p.direct` and serves WSS on its own swarm port | A public IP and inbound TCP 4001. Nothing else. |
| WSS on the machine's **own IP** | A Let's Encrypt certificate for the IP address, served by a Caddy that bitsocial-cli downloads and runs | Inbound TCP 80 and 443, and [permission to use port 443](#letting-the-seeder-use-port-443) |
| **WebTransport** on UDP 4001 | kubo's default | Inbound UDP 4001 |
| **WebTransport** on UDP 443 | An extra kubo listener | Inbound UDP 443, and [permission to use port 443](#letting-the-seeder-use-port-443) |

One working WSS address is enough for browsers. The two WSS addresses exist because they fail for different reasons:

- AutoTLS depends on the public `libp2p.direct` service, which nobody has committed to running. It was down from 2026-10-31 ([p2p-forge#97](https://github.com/ipshipyard/p2p-forge/issues/97)), and for that time every AutoTLS address stopped resolving. It also never registers for a node behind NAT.
- The address on the machine's own IP depends only on Let's Encrypt, but it needs port 443.

UDP 443 matters for a similar reason: some consumer ISPs drop IPv4 UDP to port 4001, and none we tested filter UDP 443 because HTTP/3 uses it ([pkc-js#475](https://github.com/pkcprotocol/pkc-js/issues/475)).

### What Docker Compose does automatically

`docker-compose.yml` sets `SEEDER_REACHABILITY_SETUP=true`. On every start, once the bundled daemon is ready and before the seeder joins any pubsub topic, the seeder runs `bitsocial reachability setup --non-interactive`. Setup:

- keeps kubo's AutoTLS address;
- tries to add the WSS address on the machine's own IP and the UDP 443 WebTransport listener;
- asks the router for port forwards over UPnP when the machine is behind NAT.

Running it accepts the [Let's Encrypt Subscriber Agreement](https://letsencrypt.org/repository/); no email address is sent. It is safe to run on every start: a rerun keeps what is already set up and only adds or repairs. Its output appears in the seeder log prefixed with `[bitsocial reachability setup]`, followed by how it ended. Whatever the outcome, the seeder keeps running.

On a fresh VPS with a public IP and no further steps, the AutoTLS address works and the parts on port 443 are skipped. That is a working seeder for browsers. Add port 443 to make it hold up when `libp2p.direct` is down or a visitor's network filters UDP 4001.

Set `SEEDER_REACHABILITY_SETUP=false` on the host to turn the automatic step off:

```sh
SEEDER_REACHABILITY_SETUP=false docker compose up -d
```

It is never run for a daemon the seeder did not start (set that one up with its own `bitsocial reachability setup`), and never on a [votes-only seeder](#run-a-votes-only-seeder), which runs no daemon. The votes node gets its own AutoTLS address by itself.

### Letting the seeder use port 443

Ports below 1024 are reserved on Linux, and the container runs as a non-root user. Run this once on the host, then restart the container:

```sh
sudo sysctl -w net.ipv4.ip_unprivileged_port_start=443
echo 'net.ipv4.ip_unprivileged_port_start=443' | sudo tee /etc/sysctl.d/99-bitsocial-seeder.conf
docker compose restart
```

The first line applies it now, the second keeps it across reboots. The setting lets any program on the host listen on ports 443 and above (80 stays reserved), and it reaches the container because the compose file uses `network_mode: host`.

Adding `cap_add: [NET_BIND_SERVICE]` to the compose file, which bitsocial-cli suggests for Docker, does **not** work with this image: Docker grants added capabilities only to a process running as root. When setup is refused port 443, the seeder log prints the command above.

### Firewall

Allow these inbound in your provider's firewall, and in `ufw` or `firewalld` if the host runs one, for both IPv4 and IPv6:

| Port | For |
|---|---|
| TCP 4001, UDP 4001 | kubo swarm, the AutoTLS WSS address, WebTransport |
| TCP 80, TCP 443 | The Let's Encrypt certificate for the IP and the WSS address on it |
| UDP 443 | WebTransport for networks that filter UDP 4001 |
| TCP 6742, TCP 6743 | The votes node ([votes seeding](#seed-pubsub-votes-directory-contests)) |

Keep the PKC and Kubo RPC ports private to the host.

### Enable IPv6

If your provider offers a routed IPv6 address, use it; it is often a free checkbox. kubo already listens on IPv6, so it announces the address as soon as the host has one. In our tests from a residential connection whose ISP dropped IPv4 UDP 4001, browsers opened a WebTransport session over IPv6 in under half a second where IPv4 timed out.

Assign the provider's address and gateway on the host (netplan, or the provider's cloud-init), then confirm:

```sh
ip -6 route show default
ping -6 -c 3 ipv6.google.com
```

Keep `network_mode: host` in the compose file. A bridged container would also need Docker's own IPv6 networking turned on.

### Check the result

The seeder reads `bitsocial reachability status` a couple of minutes after the daemon is ready, then every five minutes until it has an answer, then hourly. It logs the result once and again only when it changes:

```
bitsocial-seeder:reachability browsers can reach this seeder: should be able to connect over WSS (a handshake from this machine succeeded through ...)
bitsocial-seeder:reachability desktop nodes (kubo/helia) can connect (AutoNAT reached ...)
bitsocial-seeder:reachability browser addresses announced: /ip4/.../tcp/443/tls/sni/.../ws, /dns4/....libp2p.direct/tcp/4001/tls/ws (AutoTLS)
bitsocial-seeder:reachability certificate for ... expires ... (140 h left)
```

When browsers cannot connect, or only partly, the first line says so and `what to do` lines follow with the fixes bitsocial-cli suggests. `not known yet` is normal for the first minutes: kubo needs peers before its reachability can be tested.

For the full picture, including whether each requirement is met:

```sh
docker compose exec bitsocial-seeder npx bitsocial reachability status --pkcOptions.dataPath /data/bitsocial
```

The check is a handshake made from the seeder's own machine, so it cannot see a provider firewall. `browsers can reach` means they should be able to. The proof is a test from another network: `setup` prints a `curl` command for that.

To see the addresses kubo announces:

```sh
docker compose exec bitsocial-seeder sh -c 'IPFS_PATH=/data/bitsocial/.bitsocial-cli.ipfs node_modules/.bin/ipfs id'
```

Browser-dialable addresses are the ones ending in `/tls/ws` or `/tls/sni/.../ws`, and the `/webtransport/certhash/...` ones. A seeder that lists none of them is invisible to browsers.

### Your own domain or reverse proxy

The automatic step only covers the certificate for the IP. If port 443 is already taken by a web server, or you want an address on your own domain, run setup by hand with `--domain` or `--announce`:

```sh
docker compose exec bitsocial-seeder npx bitsocial reachability setup --domain node.example --pkcOptions.dataPath /data/bitsocial
```

The automatic rerun on later starts keeps those choices. The [bitsocial-cli reachability guide](https://github.com/bitsocialnet/bitsocial-cli/blob/master/docs/reachability.md) covers these paths, Tailscale Funnel for nodes behind NAT, and troubleshooting.

## Configuration

The default config expects:

- PKC RPC: `ws://127.0.0.1:9138`
- Kubo RPC: `http://127.0.0.1:50019/api/v0`
- community lists: official `bitsocialnet/lists` 5chan and Seedit directory files
- daemon data: `/data/bitsocial`

On Linux hosts the compose file uses `network_mode: host`, so the container can reach the host daemon through `127.0.0.1`.
If no host daemon is running, the container starts its bundled daemon on those same local RPC addresses.
On SIGTERM or SIGINT the seeder stops that bundled daemon before it exits, giving bitsocial-cli up to 20 seconds to shut down its communities and Kubo before it is killed; the compose file sets `stop_grace_period: 30s` so Docker waits for it. An external daemon is left running.

**A daemon that is down does not stop a combined seeder from seeding votes.** On a seeder running both halves, the daemon is a dependency of the community half only, so an unreachable or slow-to-start daemon no longer exits the process — the votes workers start immediately and the daemon is retried in the background (10s, doubling to 5 minutes), logging `community seeding is DOWN … votes seeding is unaffected` on each attempt. The community workers start as soon as it comes up. This matters under `restart: unless-stopped`: exiting used to crash-loop the container, and every restart re-ran the votes cold join and re-announced to the routers, degrading votes seeding for a reason unrelated to it. A **communities-only** seeder still exits on a daemon failure, because nothing would be left running.

Useful environment overrides:

```sh
# Community seeding only; a votes-only seeder never opens the PKC RPC
PKC_RPC_URL=ws://127.0.0.1:9138
# Required for community seeding; optional (but useful) for votes — see "Run a votes-only seeder"
KUBO_RPC_URL=http://127.0.0.1:50019/api/v0
# Kubo RPC used for pubsub subscriptions; defaults to KUBO_RPC_URL
PUBSUB_KUBO_RPC_URL=http://127.0.0.1:50019/api/v0
IPFS_GATEWAY_URL=http://127.0.0.1:6473
# Default; 'none' disables community seeding (votes-only seeder, which needs no daemon)
COMMUNITY_LIST_SOURCES=https://api.github.com/repos/bitsocialnet/lists/contents/5chan-directories?ref=master,https://api.github.com/repos/bitsocialnet/lists/contents/seedit-directories?ref=master
COMMUNITY_EXTRA_LIST_SOURCES=/data/extra-communities.json
# How often the community list sources are re-read ("the discovery interval"); default 10 minutes
DISCOVER_INTERVAL_MS=600000
# Minimum time between re-providing a community's pubsub routing CIDs; default 6 hours
PUBSUB_ROUTING_PROVIDE_INTERVAL_MS=21600000
# Only consulted when community seeding is on; a votes-only seeder never autostarts a daemon
SEEDER_DAEMON_AUTOSTART=true
SEEDER_DAEMON_DATA_PATH=/data/bitsocial
SEEDER_DAEMON_LOG_PATH=/data/logs
# Run "bitsocial reachability setup" against the bundled daemon on every start; see
# "Reachability from browsers". Default false; docker-compose.yml sets true
SEEDER_REACHABILITY_SETUP=false
# How long that setup may take before it is stopped; default 10 minutes
SEEDER_REACHABILITY_SETUP_TIMEOUT_MS=600000
# How long to wait for an autostarted daemon's RPCs to come up, and how long they must
# stay up before the daemon counts as ready
SEEDER_DAEMON_READY_TIMEOUT_MS=120000
SEEDER_DAEMON_READY_STABLE_MS=2500
SEEDER_DB_PATH=/data/seeder.db
# Legacy JSON state file migrated into the database on first start; the mirror write can
# be disabled with SEEDER_STATE_WRITE_FILE=false
SEEDER_STATE_PATH=/data/seederState.json
SEEDER_STATE_WRITE_FILE=true
# Default 10 public communities; use "unlimited" to opt out or 0 for extras only
MAX_COMMUNITIES=10
# Default 2; the Docker image and compose file set 1
PIN_CONCURRENCY=2
SEEDER_UPDATE_CHECK_ENABLED=true
SEEDER_UPDATE_CHECK_INTERVAL_MS=86400000
SEEDER_UPDATE_CHECK_TIMEOUT_MS=5000
# Default; 'none' disables votes seeding (communities-only seeder)
VOTES_MANIFEST_SOURCES=https://raw.githubusercontent.com/bitsocialnet/lists/master/5chan-directory-criteria.jsonc
VOTES_HTTP_ROUTER_URLS=https://peers.pleb.bot,https://routing.lol,https://routerofbitsocial.xyz,https://bsotracker.online
VOTES_LIBP2P_HOST=0.0.0.0
VOTES_LIBP2P_TCP_PORT=6742
VOTES_LIBP2P_WS_PORT=6743
VOTES_RECONCILE_INTERVAL_MS=600000
# Per-chain RPC override, keyed by chain id; the published 5chan manifest counts in Base Sepolia
VOTES_CHAIN_RPC_URLS='{"84532":["https://sepolia.base.org"]}'
VOTES_ETH_RPC_URLS=https://eth.drpc.org,https://ethereum-rpc.publicnode.com
VOTES_PEER_KEY_PATH=/data/votes-peer.key
VOTES_BLOCKSTORE_PATH=/data/votes-blockstore
# Unreferenced and unused for 24 hours before deletion; 0 disables votes blockstore GC
VOTES_BLOCKSTORE_GC_GRACE_MS=86400000
VOTES_DATASTORE_PATH=/data/votes-datastore
VOTES_DATA_PATH=/data/votes-cache
VOTES_FETCH_MAX_STREAMS=256
# Peers connected to the votes node at once; each open 5chan tab is one, and more are refused
VOTES_MAX_CONNECTIONS=300
VOTES_UPDATE_CONCURRENCY=8
# How many of one peer's pubsub topics the votes node remembers; see "Votes pubsub topic limits"
VOTES_PUBSUB_MAX_TOPIC_BYTES_PER_PEER=8388608
VOTES_PUBSUB_MAX_SUBSCRIPTIONS_PER_RPC=8000
# Extra log namespaces on top of the default output; see "Logging". Unset by default
DEBUG=
```

### Logging

The seeder logs through [`@pkcprotocol/pkc-logger`](https://www.npmjs.com/package/@pkcprotocol/pkc-logger), the same logger pkc-js and the bundled daemon use. A line looks like this:

```
2026-11-30T17:49:22.655Z bitsocial-seeder:communities [publicKey=12D3KooW..., cid=Qm...] pinned in 1.2s
```

That is the time, the namespace (which part printed it), the tags (what it is about) and the message. In a terminal the time is replaced by the time since the previous line, at the end (`+2ms`).

The seeder's own lines are written to **stderr**. The bundled daemon's output, relayed with the `[bitsocial daemon]` prefix, is written to **stdout**. `docker compose logs` and `docker logs bitsocial-seeder` show both, so nothing changes there. If you redirect the output of `node start.ts` to a file yourself, redirect both: `> seeder.log 2>&1`.

**What prints by default.** The log and error lines of three families, and none of their trace lines:

| Namespace | What logs there |
|---|---|
| `bitsocial-seeder:start` | Startup, the worker loops, shutdown, update notices |
| `bitsocial-seeder:daemon` | Starting or reusing the bitsocial daemon, and the seeder's RPC connection to it |
| `bitsocial-seeder:reachability` | Whether browsers can reach the bundled daemon |
| `bitsocial-seeder:discover` | Fetching the community lists |
| `bitsocial-seeder:communities` | Subscribing to communities, pinning and providing their content |
| `bitsocial-seeder:votes` | The votes node and its contests |
| `bitsocial-seeder:db` | The SQLite database |
| `pubsub-voting:*` | The votes library inside the seeder, such as its `.bso` name resolvers at `pubsub-voting:name-resolver:<key>` |
| `pkc-js:*` | The pkc-js client the seeder talks to the daemon with |

An error line has `:error` after its namespace, for example `bitsocial-seeder:votes:error`.

**Tags.** A line about one thing names it in square brackets, so `grep` finds everything about it:

| Tag | On which lines | Value |
|---|---|---|
| `publicKey` | Lines about one community | The community's public key. pkc-js and the daemon use the same tag |
| `name` | Lines about one community that has a name | Its `.bso` name. A community listed by name only has this tag and no `publicKey` |
| `cid` | Pin, unpin and provide lines | The CID being pinned or provided |
| `contestId` | Lines about one votes contest | The contest's id from the manifest, for example `5chan-dir-g-vote-test-1` |

`contestId` is specific to the seeder. The other three are the tags pkc-js uses, so one command follows a community through the seeder's log:

```sh
docker compose logs bitsocial-seeder | grep 'publicKey=<key>'
```

**Seeing more or less with `DEBUG`.** `DEBUG` adds to the default output; it never replaces it. With Docker Compose, put it in the `.env` file next to `docker-compose.yml`:

```sh
# Also the trace lines of the seeder's pkc-js client
DEBUG=pkc-js:*
# Also the trace lines of everything the seeder prints by default
DEBUG=bitsocial-seeder:*,pubsub-voting:*,pkc-js:*
# Also another library, here the votes node's gossipsub
DEBUG=libp2p:gossipsub*
# Less: no pkc-js lines at all
DEBUG=-pkc-js:*
# Errors of the seeder only, when reading: every error namespace ends in :error
docker compose logs bitsocial-seeder | grep ':error '
```

Naming one of the three default families turns its trace lines on. A pattern that starts with `-` hides what it matches and always wins.

The bundled daemon is started with the same `DEBUG` you set, and with none when you set none, in which case it uses its own default (`bitsocial*,pkc*,-pkc*trace`). A `DEBUG` that does not name the daemon's namespaces therefore narrows what the daemon records. To add to the seeder's output and keep the daemon's default, include it: `DEBUG=libp2p:gossipsub*,bitsocial*,pkc*,-pkc*trace`.

Docker keeps the last 50 MB of the seeder's output (five files of 10 MB, set under `logging` in `docker-compose.yml`). Raise `max-size` there if you turn trace lines on and want more history.

### The bundled daemon's log

The daemon's output appears in the seeder log prefixed with `[bitsocial daemon]`, as the daemon printed it. The daemon also writes its own detailed log under `SEEDER_DAEMON_LOG_PATH` as rotated JSON lines files (`bitsocial_cli_daemon_<start>.jsonl`), which replaced the plain-text `.log` files in bitsocial-cli 0.20. Read it with `bitsocial logs`:

```sh
docker compose exec bitsocial-seeder npx bitsocial logs --logPath /data/logs --tail 50
```

Lines about a community carry its public key as a tag, so one community's history can be picked out:

```sh
docker compose exec bitsocial-seeder npx bitsocial logs --logPath /data/logs | grep 'publicKey=<key>'
```

Do not point a second daemon at the same log directory: each daemon keeps the directory within its size limit by deleting the oldest files, which can be the other daemon's.

### Votes blockstore garbage collection

On each manifest reconcile, the seeder scans its dedicated votes blockstore. A block is
eligible for deletion only after it stays unreferenced and unused for
`VOTES_BLOCKSTORE_GC_GRACE_MS` (default 24 hours); set this to `0` to disable GC. Restarts
reset the grace period. Live checkpoint roots/chunks and admitted bundles, including votes
awaiting verification, are retained through the voting library's `retainsBlock()` API.
References are checked again under a per-block lock immediately before deletion, and
reads/writes reset eligibility. This reclaims old checkpoints, dropped contests' blocks,
and unused fetched blocks without touching the separate checkpoint snapshots in `VOTES_DATA_PATH`.

The bundled voting library exposes the live references used by GC. Keep
`VOTES_BLOCKSTORE_PATH` dedicated to this seeder and
never share it with another process or application: GC cannot account for their references.
This is retention cleanup, not a disk quota; live state and blocks used within the grace
period can still grow, so operators should monitor disk space.

### Votes pubsub topic limits

The votes node remembers which pubsub topics each connected peer follows, and only publishes
to a peer on topics it remembers. Two limits cap how many it remembers per peer. Both drop the
excess silently: nothing is logged, and that peer simply gets no messages from this seeder on
the forgotten topics.

| variable | default | what it limits |
|---|---|---|
| `VOTES_PUBSUB_MAX_TOPIC_BYTES_PER_PEER` | `8388608` (8 MiB) | Memory spent on one peer's topics. A topic costs its name's length plus about 1 KiB, so 8 MiB is about 8,000 topics. Subscriptions past the budget are ignored. |
| `VOTES_PUBSUB_MAX_SUBSCRIPTIONS_PER_RPC` | `8000` | Subscriptions accepted in one message. A peer announces all its topics in a single message when it connects, and a message over the limit is dropped whole, so that peer is known for none of its topics. |

To size them, take the largest number of topics you expect one peer to follow: set the second
variable to that number and the first to that number times 1,100. Raise them together, because
the lower of the two decides. The byte budget is an upper bound per connected peer, not memory
reserved up front. It is still memory any peer can make the seeder spend: the votes node is
public, so keep the budget times the number of peers that could connect well below the
seeder's heap cap (1 GiB in `docker-compose.yml`) before raising it. Without these settings gossipsub allows about 1,000 topics per peer by bytes
and 5,000 per message.

These limits cover what this seeder remembers about other peers. How many of the seeder's own
topics other nodes remember is decided by those nodes.

### Public seeder defaults

`COMMUNITY_LIST_SOURCES` points at the GitHub contents APIs for both
`bitsocialnet/lists/5chan-directories` and `bitsocialnet/lists/seedit-directories`.
The seeder re-reads every non-default JSON file from both folders on the normal
discovery interval. New directory files and changes to existing files therefore
reach current seeders without another package release or restart.

Older releases and old Docker Compose files only poll `5chan-directories`,
because Compose sets this environment variable explicitly. For compatibility,
public seed targets that those installs must see can temporarily be mirrored in
`bitsocialnet/lists/5chan-directories/bitsocial-seeder-communities.json`.
Existing seeders fetch every JSON file in that folder except `*-defaults.json`,
while 5chan clients and stats tooling only treat files named
`5chan-<code>-directory.json` as real 5chan directories.

Keep that compatibility mirror until old folder-only installs have had time to
upgrade. Current installs use the two directory folders themselves as the
canonical public sources, avoiding a generated aggregate that could drift from
the client directory lists.

## State

The seeder keeps its operational state in a single SQLite file at `SEEDER_DB_PATH` (defaults to `./seeder.db`, set to `/data/seeder.db` in the Docker image). The file holds the seeded community list, per-pin bookkeeping for stale-pin GC, the pubsub-routing re-provide throttle, and the durable work queues + scheduler powered by [honker](https://github.com/russellromney/honker).

On first start the seeder will migrate any pre-existing `seederState.json` into the database. After migration the JSON file is no longer read or written and can be removed at the operator's discretion.

Inspect state with the host's `sqlite3` against the file directly, e.g. `sqlite3 /data/seeder.db 'SELECT community_key, address FROM communities'`.

The seeder checks npm for a newer `@bitsocial/bitsocial-seeder` release on
startup and once per day after that. When a newer release exists, it prints an
update notice in the logs. Set `SEEDER_UPDATE_CHECK_ENABLED=false` to disable
that check.

The same check also watches the bundled runtime packages, including
`@bitsocial/bitsocial-cli` and `@pkcprotocol/pkc-js`. Upgrading the seeder
package or Docker image upgrades the bundled daemon used by
`SEEDER_DAEMON_AUTOSTART=true`. If the seeder is reusing an already-running
external `bitsocial daemon`, upgrade and restart that daemon separately; the
seeder does not install over or restart externally managed daemon processes.

## VPS Sizing

For public seeding, size the host like a small Kubo node plus a lightweight Node.js seeder process.
The seeder wrapper is small, but with `SEEDER_DAEMON_AUTOSTART=true` it also runs a bundled Bitsocial daemon and Kubo IPFS node. A [votes-only seeder](#run-a-votes-only-seeder) runs neither, so it needs far less — the embedded votes node plus its blockstore and checkpoint snapshots, which is a small fraction of these numbers.

Recommended starting point:

- CPU: 2 vCPU.
- Memory: 4 GiB can work for a low-cost trial, especially with swap, but 6 GiB or more is the safer target for unattended public seeders. Kubo's [published baseline](https://docs.ipfs.tech/install/command-line/#system-requirements) is 6 GiB memory and 2 CPU cores.
- Disk: 20 GiB minimum free space for Docker, logs, seeder state, and the IPFS repo; 50 GiB or more is more comfortable for long-running nodes or larger `MAX_COMMUNITIES` values.
- Network: a stable public IPv4 address **and** a routed IPv6 address, with unrestricted outbound TCP/UDP. IPv6 is what makes the seeder reachable from browsers on networks that filter UDP 4001, so prefer providers that hand one out. Allow the inbound ports listed under [Firewall](#firewall), and keep PKC and Kubo RPC ports private to the host.
- Transfer: avoid tiny metered bandwidth caps. Start with at least 1 TB/month included transfer and monitor provider-level bandwidth, not only `ipfs stats bw`.

The compose file ships with memory guardrails: `NODE_OPTIONS: "--max-old-space-size=1024"` caps the seeder's V8 heap (Node's default limit scales with host RAM, and lazy GC otherwise lets a long-running seeder balloon toward ~4 GiB on an 8 GiB host), and `mem_limit: 2g` is a hard container backstop that also covers native/buffer memory.
Raise both if you seed many more communities than the defaults and the seeder gets memory-starved; on tighter hosts, lower `MAX_COMMUNITIES` before lowering the caps.

The default community sources are dozens of small directory communities plus a short supplemental seeder list, not full media archiving.
Disk and bandwidth mostly scale with `MAX_COMMUNITIES`, pinned page/update size, pubsub activity, and Kubo/libp2p overhead.
On small VPSes, lower `MAX_COMMUNITIES` if needed (default 10) and keep `PIN_CONCURRENCY=1` (the Docker default).

Bitsocial configures delegated HTTP routing/tracker endpoints for provider lookups, so it should be lighter than an untuned Kubo node doing full DHT provider sweeps.
It still runs Kubo and joins pubsub topics, so treat it as Kubo-class infrastructure rather than a static HTTP service.

## Local Development

```sh
npm install
npm test
npm start
```

## Releases

Releases are driven by the `version` in `package.json`. On a successful push to
`master`, CI updates `CHANGELOG.md`, pushes versioned Docker image tags, publishes
`@bitsocial/bitsocial-seeder` to npm with trusted publishing, and creates the
matching GitHub Release.

The npm trusted publisher should be configured for:

- npm package: `@bitsocial/bitsocial-seeder`
- GitHub repository: `bitsocialnet/bitsocial-seeder`
- workflow filename: `release.yml`
- allowed action: `npm publish`

The package must exist on npm before trusted publishing can be configured. After
the first package version exists, future releases should publish through CI
without long-lived npm tokens.

For initial npm bootstrap, backfill historical package versions before cutting
the next release if you want npm to show the full release line. Publish `0.1.0`
and `0.1.1` only from their matching release code plus the minimum npm metadata
needed for the scoped package; do not publish current code under an old version.
