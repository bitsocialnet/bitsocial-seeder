# Changelog

## [0.10.28](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.27...v0.10.28) (2027-01-02)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.28`

### Changes

- fix(deps): upgrade ws to 8.23.4 ([25aa04b](https://github.com/bitsocialnet/bitsocial-seeder/commit/25aa04b675548cb1570f44689ecc8166aa9ebc0a))

## [0.10.27](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.26...v0.10.27) (2027-01-01)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.27`

### Changes

- fix(votes): carry more browsers per votes node ([5bdd944](https://github.com/bitsocialnet/bitsocial-seeder/commit/5bdd9440bc60606adddd309b45dc6ec9e071b56d))
- fix(votes): open the datastore so old peer files are removed ([d38ac87](https://github.com/bitsocialnet/bitsocial-seeder/commit/d38ac87bb5880afc6a6537ad5db3624617148dfd))

## [0.10.26](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.25...v0.10.26) (2026-12-22)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.26`

### Changes

- fix(communities): resubscribe a community that pkc-js stopped [skip github-alerts] ([8c40280](https://github.com/bitsocialnet/bitsocial-seeder/commit/8c40280a884332caeeb108997a1901cf11736ee9))
- fix(pubsub): rejoin community pubsub topics Kubo no longer has [skip github-alerts] ([826f955](https://github.com/bitsocialnet/bitsocial-seeder/commit/826f9557e11007a5684049b2b14491102b74a194))
- fix(pins): queue a pin add again after honker abandons it [skip github-alerts] ([a075f67](https://github.com/bitsocialnet/bitsocial-seeder/commit/a075f67edd2db6451acc987e5e5349f1351c9037))
- fix(scheduler): drop tick entries left by an earlier run at boot [skip github-alerts] ([76f1c04](https://github.com/bitsocialnet/bitsocial-seeder/commit/76f1c04ec319a98455413c5c2074a150a5afdff0))
- fix(daemon): exit when a bundled daemon adopted on a retry dies [skip github-alerts] ([35754db](https://github.com/bitsocialnet/bitsocial-seeder/commit/35754db1b229c007437ae4644faf42a21d3e1931))
- fix(shutdown): let the bundled daemon stop gracefully on SIGTERM [skip github-alerts] ([fa250bc](https://github.com/bitsocialnet/bitsocial-seeder/commit/fa250bca827d0674e02820f626d151adb8d8db10))
- fix(pubsub): track pending topic joins before subscribing ([2d535b3](https://github.com/bitsocialnet/bitsocial-seeder/commit/2d535b3ab83a8ac0321391c6b889fe09e6fa1d13))
- fix(pins): reconcile Kubo mutations with the latest community requests ([e9bbc34](https://github.com/bitsocialnet/bitsocial-seeder/commit/e9bbc34e798f8b699ea899bd82ba5ac0108064c9))
- fix(pubsub): release a failed stream without dropping its replacement ([72fd0cd](https://github.com/bitsocialnet/bitsocial-seeder/commit/72fd0cdd4cf2c4501cf93839c882e017d5dbd7f6))
- fix(pins): renew claims during long Kubo requests ([c39718e](https://github.com/bitsocialnet/bitsocial-seeder/commit/c39718e6028f39205397e162c1e8b3884970d066))
- fix(pins): stop renewing superseded Kubo requests ([24e21c2](https://github.com/bitsocialnet/bitsocial-seeder/commit/24e21c2fb8d96b7dd3d73fb1842f267e9cfb2c5b))
- fix(pins): refresh retained owners when they return after upgrade ([777a23e](https://github.com/bitsocialnet/bitsocial-seeder/commit/777a23e3d7be510f20f143738e5bf848acc4c79f))
- fix(daemon): keep seeding when a stalled child exits behind healthy RPCs ([c7fa1da](https://github.com/bitsocialnet/bitsocial-seeder/commit/c7fa1daf6ac59e0f9a96df8c7fcb81eb164f07f2))
- fix(daemon): cancel startup and failure probes on shutdown ([53c7241](https://github.com/bitsocialnet/bitsocial-seeder/commit/53c724174b6c4bfeecc472695e149c961d1b3de1))
- fix(pubsub): keep pending registrations through topic checks ([fa336a0](https://github.com/bitsocialnet/bitsocial-seeder/commit/fa336a0e29d8350b944b5dea4e3dbe14482836e8))
- fix(pins): adopt rollback jobs and bound stalled unpins ([2474fdc](https://github.com/bitsocialnet/bitsocial-seeder/commit/2474fdcb386abb1bce18dcf04eff8a3cf0a612be))

## [0.10.25](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.24...v0.10.25) (2026-12-19)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.25`

### Changes

- fix(deps): upgrade pkc-js to 0.0.194 (#53) ([2b27955](https://github.com/bitsocialnet/bitsocial-seeder/commit/2b27955a8e7524ee74fd0f6451e8ad5a0aecae93))

## [0.10.24](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.23...v0.10.24) (2026-12-19)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.24`

### Changes

- fix(config): remove third-party HTTP routers from the votes defaults (#52) ([e308d08](https://github.com/bitsocialnet/bitsocial-seeder/commit/e308d08c42b24370f225327c167fda12369dc0ac))

## [0.10.23](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.22...v0.10.23) (2026-12-13)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.23`

### Changes

- fix(deps): upgrade pkc-js 0.0.185, bitsocial-cli 0.25.0, bso-resolver 0.3.2, pubsub-voting 0.8.0 (#50) ([99eb446](https://github.com/bitsocialnet/bitsocial-seeder/commit/99eb446900a5d212ab83e3f2d8c0a507a7b7df25))

## [0.10.22](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.21...v0.10.22) (2026-12-09)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.22`

### Changes

- fix(deps): upgrade @pkcprotocol/pkc-js 0.0.172 -> 0.0.176 and pin ws 8.23.1 (#48) ([fb9ee0c](https://github.com/bitsocialnet/bitsocial-seeder/commit/fb9ee0c6cc3baa8139b5c05ff8c8eb074a0277bd))

## [0.10.21](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.20...v0.10.21) (2026-12-07)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.21`

### Changes

- fix(deps): upgrade @pkcprotocol/pkc-js 0.0.170 -> 0.0.172 (#46) [skip github-alerts] ([1f8cfc9](https://github.com/bitsocialnet/bitsocial-seeder/commit/1f8cfc9bbe9c5a7f8efad25de911d3a32eead163))

## [0.10.20](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.19...v0.10.20) (2026-12-01)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.20`

### Changes

- fix(deps): upgrade @bitsocial/pubsub-voting 0.7.16 -> 0.7.17 so name lookups fail over across RPC providers ([b88a24d](https://github.com/bitsocialnet/bitsocial-seeder/commit/b88a24df08eddac254c9639b685914306aa1f062))
- fix(votes): log why each name resolver failed and keep RPC API keys out of resolver keys ([92059d6](https://github.com/bitsocialnet/bitsocial-seeder/commit/92059d6f4a475d04855a9218580de4e05ea73a68))
- fix(votes): read a failed resolver's reason from the error's cause chain ([490d42b](https://github.com/bitsocialnet/bitsocial-seeder/commit/490d42b34d61dd1b90197c32dfe3d24fb19362d1))
- fix(deps): upgrade bitsocial-cli 0.20.1 -> 0.21.0, bso-resolver 0.1.0 -> 0.2.0, @pkcprotocol/pkc-js 0.0.167 -> 0.0.169 ([53f09cb](https://github.com/bitsocialnet/bitsocial-seeder/commit/53f09cb63e0aadf2513152949c0a18720e94d390))
- fix(deps): upgrade @pkcprotocol/pkc-js 0.0.169 -> 0.0.170 ([93f125d](https://github.com/bitsocialnet/bitsocial-seeder/commit/93f125d91d69be5906dae6129137137a101fe4a0))
- fix(votes): keep a resolver failure on one line when the provider's reason spans several ([73c5ae0](https://github.com/bitsocialnet/bitsocial-seeder/commit/73c5ae037501bd8a0ed72b1fb518d31c8a89000d))

## [0.10.19](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.18...v0.10.19) (2026-12-01)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.19`

### Changes

- fix(deps): upgrade @bitsocial/pubsub-voting 0.7.15 -> 0.7.16 and drop the name-resolver log wrapper ([0a358bd](https://github.com/bitsocialnet/bitsocial-seeder/commit/0a358bdfc247b5e705bce3a15bf01fddf0a7d98a))
- feat(logging): log through pkc-logger with namespaces and tags ([bde94a3](https://github.com/bitsocialnet/bitsocial-seeder/commit/bde94a36744fb7894d6654b7490ff6b6ce02d8b9))
- fix(logging): keep trace lines off by default and make the log tests independent of DEBUG ([524e9a9](https://github.com/bitsocialnet/bitsocial-seeder/commit/524e9a9e5469c7e6fe3557c396b0afa6ac702f67))

## [0.10.18](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.17...v0.10.18) (2026-11-30)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.18`

### Changes

- fix(deps): upgrade @pkcprotocol/pkc-js 0.0.163 -> 0.0.167, bitsocial-cli 0.19.148 -> 0.20.1, pubsub-voting 0.7.12 -> 0.7.15 ([a2b4d5f](https://github.com/bitsocialnet/bitsocial-seeder/commit/a2b4d5fd5f92d352c8209050c024b4f5d020c1a0))
- feat(votes): raise and expose the gossipsub per-peer topic limits ([30d5a08](https://github.com/bitsocialnet/bitsocial-seeder/commit/30d5a08983feab21a1f667e382c77dadbe1b628b))
- feat(reachability): set up browser reachability for the bundled daemon and log who can connect ([6ad3a21](https://github.com/bitsocialnet/bitsocial-seeder/commit/6ad3a21c02236749a9d0930644229be6dadeec77))
- docs(readme): document browser reachability, IPv6, firewall ports and the daemon log ([98da933](https://github.com/bitsocialnet/bitsocial-seeder/commit/98da9336ef05d02bd66a030fae8fe6c42e0d5ca3))
- fix(reachability): forward SEEDER_REACHABILITY_SETUP_TIMEOUT_MS in docker-compose.yml ([ed2a2b9](https://github.com/bitsocialnet/bitsocial-seeder/commit/ed2a2b93289314365e6b1bb828fd85461e10b880))
- fix(votes): default the gossipsub per-peer topic budget to 8 MiB and 8,000 subscriptions ([caf8a4c](https://github.com/bitsocialnet/bitsocial-seeder/commit/caf8a4c5475f87b9c06b91706866e4b2a493296f))
- fix(reachability): return from a timed-out CLI call even when a descendant holds its pipes ([df61ad2](https://github.com/bitsocialnet/bitsocial-seeder/commit/df61ad253c84e3bbcaf46c0a5da31bc382d0b26a))

## [0.10.17](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.16...v0.10.17) (2026-11-26)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.17`

### Changes

- fix(deps): upgrade @pkcprotocol/pkc-js 0.0.138 -> 0.0.163, bitsocial-cli 0.19.129 -> 0.19.148 (#39) ([e660ae6](https://github.com/bitsocialnet/bitsocial-seeder/commit/e660ae6d73457d7479e254ee87130379a3291a08))

## [0.10.16](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.15...v0.10.16) (2026-11-20)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.16`

### Changes

- chore(ci): skip Claude reviews on draft PRs [skip ci] [skip github-alerts] ([54e1241](https://github.com/bitsocialnet/bitsocial-seeder/commit/54e12415a73e72400e63a7707a6d23eab5153d6d))
- docs(readme): stop calling the seeder an experimental repository ([7cd963b](https://github.com/bitsocialnet/bitsocial-seeder/commit/7cd963b6e9ac4c10df17c1b4e909b9f74180787c))

## [0.10.15](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.14...v0.10.15) (2026-11-10)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.15`

### Changes

- chore(deps): pkc-js 0.0.138, pubsub-voting 0.7.12, bitsocial-cli 0.19.129, libp2p and helia to latest ([5e3c390](https://github.com/bitsocialnet/bitsocial-seeder/commit/5e3c390371faccf576c03b03d5e8e09f9e48c5a2))

## [0.10.14](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.13...v0.10.14) (2026-11-05)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.14`

### Changes

- fix: pin each community's current record (updateCid) ([617abc4](https://github.com/bitsocialnet/bitsocial-seeder/commit/617abc4c046db84e561c61deca18a4177b538fc6))

## [0.10.13](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.12...v0.10.13) (2026-10-30)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.13`

### Changes

- chore(deps): drop the ws@8 override ([3d67e34](https://github.com/bitsocialnet/bitsocial-seeder/commit/3d67e3482076996183fbaea09db830f7795aae78))

## [0.10.12](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.11...v0.10.12) (2026-10-30)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.12`

### Changes

- chore(deps): pkc-js 0.0.131, bitsocial-cli 0.19.117; keep shutdown handlers past pkc-js's signal-exit ([aabcafc](https://github.com/bitsocialnet/bitsocial-seeder/commit/aabcafcf03cd7025228bd0e5172a7d8cbfc9a9ac))
- chore(deps): raise the undici@7 override to 7.30.1, the copy pkc-js 0.0.131 pins ([ca54045](https://github.com/bitsocialnet/bitsocial-seeder/commit/ca5404590ab8f3899ce8c539026c42fed95cf960))
- chore(deps): raise the ws@8 override to 8.22.0, the copy pkc-js 0.0.131 pins ([324cc15](https://github.com/bitsocialnet/bitsocial-seeder/commit/324cc1528bae17488720787c6352d941325d040f))
- chore: retrigger workflow runs ([44c659d](https://github.com/bitsocialnet/bitsocial-seeder/commit/44c659d61c613232e8f75f19c9a60519a8ce7630))

## [0.10.11](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.10...v0.10.11) (2026-10-25)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.11`

### Changes

- ci: add Claude Code review workflow ([669f6e0](https://github.com/bitsocialnet/bitsocial-seeder/commit/669f6e023eb8c5e97aacd1bd60fefb61b4b70f04))
- ci: update Claude Code review workflow from bitsocialnet/5chan [skip ci] [skip github-alerts] ([fb6c8b1](https://github.com/bitsocialnet/bitsocial-seeder/commit/fb6c8b1897178fd6228955d9fe1f48cb2425479f))
- ci: update Claude Code review workflow from bitsocialnet/5chan [skip ci] [skip github-alerts] ([c500474](https://github.com/bitsocialnet/bitsocial-seeder/commit/c5004741daa95a9f593dccfb1f6491a939d3511c))
- fix(deps): patch undici, zod, express and proxy-addr advisories [skip github-alerts] ([34514f3](https://github.com/bitsocialnet/bitsocial-seeder/commit/34514f39e3b4e349e24b9ccfee8835746fa6030f))

## [0.10.10](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.9...v0.10.10) (2026-10-12)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.10`

### Changes

- chore(deps): pubsub-voting 0.7.10 (served checkpoint ages out decayed bundles, pubsub-voting#52) ([94248d9](https://github.com/bitsocialnet/bitsocial-seeder/commit/94248d928609e46f9dc5aaf260de44753073c7d7))

## [0.10.9](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.8...v0.10.9) (2026-10-12)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.9`

### Changes

- docs(readme): seeders make NAT-hosted communities reachable from browsers ([e737519](https://github.com/bitsocialnet/bitsocial-seeder/commit/e7375197c00fb85c9919a2518c1d629fbd2b156f))
- test: e2e browser publish to a NAT-hosted community through the seeder ([dc34e54](https://github.com/bitsocialnet/bitsocial-seeder/commit/dc34e543c19cd25a1e71d22661e7c99bc75ae551))
- test: NAT owner discovers the seeder through the http router, no bootstrap peer ([18328de](https://github.com/bitsocialnet/bitsocial-seeder/commit/18328de8683d31bc4a01d0d8918719f6f83d8a0a))
- test: bound the positive publish in the NAT owner e2e ([682cfb4](https://github.com/bitsocialnet/bitsocial-seeder/commit/682cfb4e24a96865172136be70670adb48b035b4))
- chore(deps): pubsub-voting 0.7.9, bitsocial-cli 0.19.99 (pkc-js 0.0.103), viem 2.57.4 ([bc750ae](https://github.com/bitsocialnet/bitsocial-seeder/commit/bc750aeed0648717149a9f7ef97db546f19f2397))

## [0.10.8](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.7...v0.10.8) (2026-09-22)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.8`

### Changes

- chore(deps): remediate security alerts [skip github-alerts] ([51a7d4f](https://github.com/bitsocialnet/bitsocial-seeder/commit/51a7d4f8592111cc5be08b1a45e38fee11bd3199))
- fix: cap default community seeding and reclaim obsolete vote blocks ([08b8eca](https://github.com/bitsocialnet/bitsocial-seeder/commit/08b8eca4c1f5b5ab3ffd58bbb7338acb15ab0633))

## [0.10.7](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.6...v0.10.7) (2026-09-03)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.7`

### Changes

- fix(deps): upgrade @bitsocial/pubsub-voting to 0.7.4 ([63b5084](https://github.com/bitsocialnet/bitsocial-seeder/commit/63b5084ee04894846f6581a9f8138d1830530404))

## [0.10.6](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.5...v0.10.6) (2026-09-01)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.6`

### Changes

- fix(deps): upgrade @bitsocial/pubsub-voting to 0.7.0 (helia 7 / gossipsub 17 votes node) ([ba7f2a3](https://github.com/bitsocialnet/bitsocial-seeder/commit/ba7f2a3a83d914f433a48289f1890b212670460f))
- fix(deps): upgrade bitsocial-cli to 0.19.94 and pkc-js to 0.0.85 ([a1a1704](https://github.com/bitsocialnet/bitsocial-seeder/commit/a1a17044c801b2c0d310a8ae77049093ea8938e5))

## [0.10.5](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.4...v0.10.5) (2026-08-18)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.5`

### Changes

- test(votes): reproduce the unsigned provider announce rejected by verifying routers ([11863d5](https://github.com/bitsocialnet/bitsocial-seeder/commit/11863d5172579306898c7d5c9b7712f55a10bd39))
- fix(deps): upgrade @bitsocial/pubsub-voting to 0.6.1, signing provider announces ([2b2f566](https://github.com/bitsocialnet/bitsocial-seeder/commit/2b2f566dd96e2eeb300b734eb9c317cb9be0aa93))
- docs(votes): record why the announcer exists (no Routing V1 provider-write yet) ([9a888e5](https://github.com/bitsocialnet/bitsocial-seeder/commit/9a888e54e2978304d1bc344bb1a107c196e5629d))
- test(votes): check Payload.Timestamp the way the router does ([b876051](https://github.com/bitsocialnet/bitsocial-seeder/commit/b8760514b0709d7f8b65df752cee1c919b75459f))

## [0.10.4](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.3...v0.10.4) (2026-08-18)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.4`

### Changes

- chore(deps): upgrade @bitsocial/pubsub-voting to 0.6.0 ([4a6d026](https://github.com/bitsocialnet/bitsocial-seeder/commit/4a6d026137ab3933dd83090bc0e9e0db58d61b46))
- test(votes): match multiaddr ports as components, not substrings ([c1359a0](https://github.com/bitsocialnet/bitsocial-seeder/commit/c1359a0a9a63c737b5b46585c47f4574516af4ae))
- ci(docker): authenticate the web UI downloads in the image build ([52f7ee8](https://github.com/bitsocialnet/bitsocial-seeder/commit/52f7ee861d50139f15ec0f9bccde72943acbd184))
- fix(daemon): keep seeding votes when a combined seeder's daemon is down ([3699cef](https://github.com/bitsocialnet/bitsocial-seeder/commit/3699cef0a9b9a501505f35321fd7bf2633dca88b))

## [0.10.3](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.2...v0.10.3) (2026-08-18)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.3`

### Changes

- ci(release): make the release job the only publisher of :latest ([8623b64](https://github.com/bitsocialnet/bitsocial-seeder/commit/8623b64f98ce0ac55c5fbb81d0fb4abcae2c9c83))
- chore: ignore the .tmp release-notes scratch directory ([5c11a2d](https://github.com/bitsocialnet/bitsocial-seeder/commit/5c11a2d2a23cf02acd5d70503f57ab21505ff115))

## [0.10.2](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.10.0...v0.10.2) (2026-08-18)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.2`

### Changes

- chore(deps): bump bitsocial-cli to 0.19.92 and pkc-js to 0.0.83 ([d02d993](https://github.com/bitsocialnet/bitsocial-seeder/commit/d02d9939c31cf99feb99a7341b8813e4466c4692))
- chore(deps): upgrade honker-node to 0.4.5, drop patch-package ([029e584](https://github.com/bitsocialnet/bitsocial-seeder/commit/029e5843f3fcc4a0d6a30d391819040c4b32a089))
- fix(docker): drop patches COPY, add libsqlite3 for honker 0.4.5 ([167ccc6](https://github.com/bitsocialnet/bitsocial-seeder/commit/167ccc6288d817093d7dce9d0515810155939537))
- chore(deps): upgrade bitsocial-cli, pkc-js and honker-node, release 0.10.1 ([5fba06d](https://github.com/bitsocialnet/bitsocial-seeder/commit/5fba06da51fb1975495aeddbebf4b0c45dd1e488))
- ci(release): derive the version from conventional commits ([8de0c4b](https://github.com/bitsocialnet/bitsocial-seeder/commit/8de0c4b2168585e2257aad5d2cbab09d60c8fdb7))

## [0.10.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.9.0...v0.10.0) (2026-08-17)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.10.0`

### Changes

- feat(votes)!: upgrade @bitsocial/pubsub-voting to 0.5.0, release 0.10.0 ([188980d](https://github.com/bitsocialnet/bitsocial-seeder/commit/188980d602ce89e5a746a60210da32e89b8f4d75))

## [0.9.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.8.2...v0.9.0) (2026-08-09)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.9.0`

### Changes

- chore(deps): bump @bitsocial/pubsub-voting to 0.3.0, release 0.9.0 ([31d1ebc](https://github.com/bitsocialnet/bitsocial-seeder/commit/31d1ebc8f651116409521ce16372178f4da0fb9d))

## [0.8.2](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.8.1...v0.8.2) (2026-08-08)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.8.2`

### Changes

- chore(deps): upgrade the bundled bitsocial-cli and pkc-js, release 0.8.2 ([8c185c1](https://github.com/bitsocialnet/bitsocial-seeder/commit/8c185c1335c0e932f4356e7bb8c5b6f815cc42ed))

## [0.8.1](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.8.0...v0.8.1) (2026-08-07)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.8.1`

### Changes

- chore(deps): upgrade the bundled bitsocial-cli and pkc-js, release 0.8.1 ([27d0b26](https://github.com/bitsocialnet/bitsocial-seeder/commit/27d0b2634dad2f76de55684ebc483732af97dbbc))

## [0.8.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.7.0...v0.8.0) (2026-08-07)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.8.0`

### Changes

- feat!: upgrade @bitsocial/pubsub-voting to 0.2.0 (ERC-5192 gate) ([d0edb7b](https://github.com/bitsocialnet/bitsocial-seeder/commit/d0edb7bf5bccccb88506cee75302be79a02d9afe))
- chore: release 0.8.0 ([dc5d416](https://github.com/bitsocialnet/bitsocial-seeder/commit/dc5d4168066f77db69249156bf0c0638808cdbbe))

## [0.7.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.6.1...v0.7.0) (2026-07-30)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.7.0`

### Changes

- fix: a votes-only seeder no longer requires or starts a bitsocial daemon ([6d89977](https://github.com/bitsocialnet/bitsocial-seeder/commit/6d89977e1d6d05909e0c6fd476a055cf2b8b0b40))
- chore: release 0.7.0 ([b1219a8](https://github.com/bitsocialnet/bitsocial-seeder/commit/b1219a85a4886b3747ffb092fc9ca68a8c09af0a))

## [0.6.1](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.6.0...v0.6.1) (2026-07-30)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.6.1`

### Changes

- fix(votes): describe bulk root answers in the fetch-serve log ([07350a6](https://github.com/bitsocialnet/bitsocial-seeder/commit/07350a64c6a8b1b14344a6ad8601a79bbfd18ecc))
- chore: release 0.6.1 ([96fa67f](https://github.com/bitsocialnet/bitsocial-seeder/commit/96fa67f563a42354fa9ce4ad272ff7d5d2a498b0))

## [0.6.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.5.0...v0.6.0) (2026-07-29)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.6.0`

### Changes

- Update README.md ([e6d3d9f](https://github.com/bitsocialnet/bitsocial-seeder/commit/e6d3d9f9574facdec4d161c3b74e726d1016bed9))
- feat: seed @bitsocial/pubsub-votes directory contests ([8300f28](https://github.com/bitsocialnet/bitsocial-seeder/commit/8300f2869bda14b33232ac73ebdf2ea92accce8a))
- chore: upgrade @bitsocial/bitsocial-cli to 0.19.84 ([dfe3dab](https://github.com/bitsocialnet/bitsocial-seeder/commit/dfe3dabb6fb87a3d59bd10fe4ed0330d9e4d46db))
- chore: remove @pkcprotocol/pkc-js override ([0b8748c](https://github.com/bitsocialnet/bitsocial-seeder/commit/0b8748cf1d0e9a23b48d84ae6506d85fd42b4ed8))
- refactor(votes): Helia-only seeding — own blockstore, library announcer, npm pin ([9c95271](https://github.com/bitsocialnet/bitsocial-seeder/commit/9c952711d7955453a334b61efe61c562bbf0c0dd))
- feat: pubsub-voting 0.1.2, AutoTLS browser reachability, memoized chain clients ([44ff924](https://github.com/bitsocialnet/bitsocial-seeder/commit/44ff924f381536a5f1748589314d767872db5138))
- refactor(votes): AutoTLS always on, drop VOTES_PUBLIC_IP/VOTES_AUTO_TLS ([1380dec](https://github.com/bitsocialnet/bitsocial-seeder/commit/1380decfd28c1b04390cba1803d2a0132d11f398))
- fix: start.js imported checkForRuntimeDependencyUpdates but update-check.js exports checkRuntimeDependencyUpdates ([54b3b48](https://github.com/bitsocialnet/bitsocial-seeder/commit/54b3b48b23c19c5ec0bd1bbd7b3843e80de137a7))
- feat(votes): borrow the daemon Kubo's confirmed public IP for announces and AutoTLS ([d9a1ebf](https://github.com/bitsocialnet/bitsocial-seeder/commit/d9a1ebfedef1b6d858d6c4890f909b74a310906b))
- fix(votes): auto-confirm the AutoTLS /dns4 addr so it reaches the router announces ([809b031](https://github.com/bitsocialnet/bitsocial-seeder/commit/809b031fd659562bcc3356db6a249a28639fb913))
- feat(votes): chain-RPC health probe + decoded bundle and root-change logging ([03fcd5f](https://github.com/bitsocialnet/bitsocial-seeder/commit/03fcd5fa4b40ad05c430cbfe34f0f6c82ba0b028))
- feat(votes): parallel RPC racing + bitsocial-cli's six-RPC eth default ([514186a](https://github.com/bitsocialnet/bitsocial-seeder/commit/514186ab9215c27e3a9861c758dc362bb87dfb05))
- test(votes): pin chain-client behavior and wire-log decoding ([ca38049](https://github.com/bitsocialnet/bitsocial-seeder/commit/ca380490efb4a8c149365411fa1b12be188b29f9))
- feat(votes): log EIP-55 checksummed addresses so lines match wallet displays ([1b2d731](https://github.com/bitsocialnet/bitsocial-seeder/commit/1b2d731a4686456bf5b626b40d2aabae2e8c1f26))
- fix: sync package-lock (uint8arrays 5.1.1) so npm ci passes ([3234442](https://github.com/bitsocialnet/bitsocial-seeder/commit/3234442fb90f4d2831105920212304ead0f80b1c))
- feat: migrate codebase to TypeScript (erasable syntax, Node 24 type stripping) ([3ce1ce9](https://github.com/bitsocialnet/bitsocial-seeder/commit/3ce1ce971f2a85d4f7538c1ace62fa608c30d779))
- test: cover pin reconciliation, seeder state, list fetching; add daemon e2e ([74aec4f](https://github.com/bitsocialnet/bitsocial-seeder/commit/74aec4f68fb1ec9e38d083ad68a7effd4d90756a))
- test(daemon): cover edge cases with fake RPC servers; fix SIGKILL escalation ([9149903](https://github.com/bitsocialnet/bitsocial-seeder/commit/9149903f043857a8fb0ba18c079a4d68beabe96f))
- test: add start.ts boot smoke test ([5db0ce7](https://github.com/bitsocialnet/bitsocial-seeder/commit/5db0ce7f1e6f932c701c45c5f7810e934cdcc78c))
- test(daemon-e2e): cover content pins end-to-end ([02f8eb6](https://github.com/bitsocialnet/bitsocial-seeder/commit/02f8eb6dcaf25afe6819e687a306512c5e70e5c5))
- test(discover): pin source-failure behavior ([fbcb563](https://github.com/bitsocialnet/bitsocial-seeder/commit/fbcb56306114d40a55f38aa44e84b147a2741641))
- docs(readme): sync defaults with code; document missing env vars ([72c508b](https://github.com/bitsocialnet/bitsocial-seeder/commit/72c508b88955b1d100643d62c34e52159d0e697b))
- test: cover votes node/seeder, bitsocial clients, and remaining helpers ([da1e2cc](https://github.com/bitsocialnet/bitsocial-seeder/commit/da1e2cc35710b14fa7a55b9cd44a847592d2cd90))
- chore(deps): bump pubsub-voting to 0.1.4 and pkc-js to 0.0.72 ([a617064](https://github.com/bitsocialnet/bitsocial-seeder/commit/a61706484b8c280e793f1528e5b53819ddeb4e75))
- mitigate honker-node AbortSignal listener leak via patch-package ([9afad85](https://github.com/bitsocialnet/bitsocial-seeder/commit/9afad85e219c3218f2dc3d39cd3bcd8534a89676))
- pin patch-package to exact 8.0.1 ([63fa405](https://github.com/bitsocialnet/bitsocial-seeder/commit/63fa40587c63a565d685621cc81c55038a99eaf5))
- fix: let a zero-community discovery finish boot (votes-only seeder) ([6c4af3c](https://github.com/bitsocialnet/bitsocial-seeder/commit/6c4af3c37a464c835dccd89a3294860457fdc723))
- serve the Kubo peer's browser-dialable addrs over a votes fetch key (bitsocial-seeder/peers) ([0b62fae](https://github.com/bitsocialnet/bitsocial-seeder/commit/0b62faeae6366cc892dfb3d8b192569f74aa77b8))
- chore(deps): bump pubsub-voting to 0.1.5 ([acea05a](https://github.com/bitsocialnet/bitsocial-seeder/commit/acea05a926fb177f3843afbf6ade90caf58351fe))
- feat(votes): seed the published 5chan directory manifest by default ([4605d2c](https://github.com/bitsocialnet/bitsocial-seeder/commit/4605d2c0f3642852c58e6167b4868a930c017ec7))
- chore: release 0.6.0 ([0c74c00](https://github.com/bitsocialnet/bitsocial-seeder/commit/0c74c00cf354b680f54f623c84b4f71c01b7aa73))
- fix(docker): apply patches in the image and unbreak the build ([5e24da1](https://github.com/bitsocialnet/bitsocial-seeder/commit/5e24da1fb1eb0beb825d7dc59097e6500fd5e901))
- ci: install dependencies in the release job ([2e96725](https://github.com/bitsocialnet/bitsocial-seeder/commit/2e96725e64c0b03d7895d001a9b872443ccf7d99))

## [0.5.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.4.0...v0.5.0) (2026-07-10)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.5.0`

### Changes

- docs: document public seeder defaults ([ce230ee](https://github.com/bitsocialnet/bitsocial-seeder/commit/ce230eecf4e9c00cabe7228a20c8e1b21e7fd2e1))
- compose: ship memory guardrails (V8 heap cap + container mem_limit) ([3228b47](https://github.com/bitsocialnet/bitsocial-seeder/commit/3228b47a6a2c99e38943a6d79888203d07d6762e))
- Seed official Seedit directories automatically ([807ec3d](https://github.com/bitsocialnet/bitsocial-seeder/commit/807ec3da6b067df3fa8b05feb623185f8b5bc371))
- chore: release 0.5.0 ([9181770](https://github.com/bitsocialnet/bitsocial-seeder/commit/918177089978fd47072a93c371ad8f2a132fdf57))
- ci: pin npm 11 for trusted publishing ([c8ba2a1](https://github.com/bitsocialnet/bitsocial-seeder/commit/c8ba2a1231fc2be8fa09c9065d6c26324f2d22c4))

## [0.4.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.3.3...v0.4.0) (2026-06-29)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.4.0`

### Changes

- Bump Bitsocial runtime dependencies ([e49cf00](https://github.com/bitsocialnet/bitsocial-seeder/commit/e49cf0060d0d2e433d28ef706f45edc72ac3d89d))
- Warn when reusing stale external daemons ([22fa5af](https://github.com/bitsocialnet/bitsocial-seeder/commit/22fa5afc40e0b461aaec51c5b10379aaf8780be0))
- chore: release 0.4.0 ([6924772](https://github.com/bitsocialnet/bitsocial-seeder/commit/6924772014663e4fa6fa2c69e7f9c72f68b36ab9))

## [0.3.3](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.3.2...v0.3.3) (2026-06-26)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.3.3`

### Changes

- chore: upgrade @bitsocial/bitsocial-cli to 0.19.78 ([7634761](https://github.com/bitsocialnet/bitsocial-seeder/commit/7634761e9cc8377bf691a133300eb6124c878759))
- chore: upgrade @bitsocial/bitsocial-cli to 0.19.79 ([5227c5b](https://github.com/bitsocialnet/bitsocial-seeder/commit/5227c5ba0211065193918fbc151cbafe9710fc3d))

## [0.3.2](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.3.1...v0.3.2) (2026-06-18)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.3.2`

### Changes

- fix: continue pubsub provides when pins already exist ([03a13bd](https://github.com/bitsocialnet/bitsocial-seeder/commit/03a13bdcdad3abbf8ac4329464698d0f7e033f3f))

## [0.3.1](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.3.0...v0.3.1) (2026-06-15)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.3.1`

### Changes

- chore: update bitsocial runtime for v0.3.1 ([20ebfdd](https://github.com/bitsocialnet/bitsocial-seeder/commit/20ebfdd3d76381d248083369d0985064c93c1588))

## [0.3.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.2.0...v0.3.0) (2026-05-31)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.3.0`

### Changes

- docs: add Setup section with step-by-step quick-start ([3383993](https://github.com/bitsocialnet/bitsocial-seeder/commit/3383993fbb901ce3fc47868f46cc3286c356d7da))
- Add extra community list sources ([1aa01dc](https://github.com/bitsocialnet/bitsocial-seeder/commit/1aa01dc69565e6d3db482c0b7a366a88f3b5f2b8))

## [0.2.0](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.1.3...v0.2.0) (2026-05-27)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.2.0`

### Changes

- feat: persist seeder state and durable work queues in SQLite via honker ([9a126ab](https://github.com/bitsocialnet/bitsocial-seeder/commit/9a126ab2e4c2489f46a6b6218d446386f85292e0))
- docs: position seeder as supplemental and document SQLite migration ([1529699](https://github.com/bitsocialnet/bitsocial-seeder/commit/1529699655637601a84e325be20ebb52953df264))
- fix: re-enqueue discover-tick on each wait iteration to prevent boot hang ([c2c4030](https://github.com/bitsocialnet/bitsocial-seeder/commit/c2c40301457751eec52f3dcfeae5c7c17643b23f))
- refactor: extract pubsub-routing throttle helper to dedupe enqueue logic ([fc68636](https://github.com/bitsocialnet/bitsocial-seeder/commit/fc68636b072edcd61c93de556aef1b26ab6ceadd))
- fix: clear communities table when setCommunitiesSeeding is called with [] ([57a2cf6](https://github.com/bitsocialnet/bitsocial-seeder/commit/57a2cf654177618cbed1da9dfdc25c0006dbe44f))

## [0.1.3](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.1.2...v0.1.3) (2026-05-26)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.1.3`

### Changes

- feat: alert when seeder updates are available ([a04e129](https://github.com/bitsocialnet/bitsocial-seeder/commit/a04e12900c34f376abb3026dbb105c06564e3d0d))

## [0.1.2](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.1.1...v0.1.2) (2026-05-26)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.1.2`

### Changes

- fix: seed pubsub routing cids ([e703be5](https://github.com/bitsocialnet/bitsocial-seeder/commit/e703be5ffa70142f5d8a9c56a6ddf60b0e55e2e6))
- chore: pin latest bitsocial runtime deps ([9ffe19b](https://github.com/bitsocialnet/bitsocial-seeder/commit/9ffe19b1ccdc3a80c17355ee6d4e9035cb36e918))
- chore: publish seeder package from release ci ([408d615](https://github.com/bitsocialnet/bitsocial-seeder/commit/408d6156e342e1d00588b726e26d463f77ac2a55))
- fix: include optional websocket deps in release lockfile ([3a3db99](https://github.com/bitsocialnet/bitsocial-seeder/commit/3a3db9934969b6cd3dfdda06b74543b5f9b7c3ed))

## [0.1.1](https://github.com/bitsocialnet/bitsocial-seeder/compare/v0.1.0...v0.1.1) (2026-05-24)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.1.1`

### Changes

- feat: autostart bundled bitsocial daemon ([10fd76e](https://github.com/bitsocialnet/bitsocial-seeder/commit/10fd76e82a3f18a35ecc4cfac9362002c248db2b))
- Update README.md ([4d50d5d](https://github.com/bitsocialnet/bitsocial-seeder/commit/4d50d5dddda61f1a277030e1316ed3f3876682bb))
- fix: include optional websocket deps in lockfile ([8ece52b](https://github.com/bitsocialnet/bitsocial-seeder/commit/8ece52b5259947f7484c1752a0ecc2761d439352))

## [0.1.0](https://github.com/bitsocialnet/bitsocial-seeder/releases/tag/v0.1.0) (2026-05-23)

Docker image: `ghcr.io/bitsocialnet/bitsocial-seeder:0.1.0`

### Changes

- Initial bitsocial seeder ([748ef62](https://github.com/bitsocialnet/bitsocial-seeder/commit/748ef62568e9108c82455175d6cd3b6e6bb96178))
- Avoid redundant pin churn ([d28cec3](https://github.com/bitsocialnet/bitsocial-seeder/commit/d28cec3072d6981487d5bd6a9413a195252e9fb2))
- Make systemd limits configurable ([9dcec0f](https://github.com/bitsocialnet/bitsocial-seeder/commit/9dcec0faa1c9297ed78bdadb7cc9c2b109537e1b))
- Add Docker deployment ([e439403](https://github.com/bitsocialnet/bitsocial-seeder/commit/e439403b935d605a830635bd328fc21559412d2b))
- Fix Docker npm ci lockfile ([c56e1aa](https://github.com/bitsocialnet/bitsocial-seeder/commit/c56e1aac88b2398975c8937b63dd9129535b0611))
- Add release automation ([4ad9211](https://github.com/bitsocialnet/bitsocial-seeder/commit/4ad92110c25b9f3fc05db2a54a94eefd679fb61e))
