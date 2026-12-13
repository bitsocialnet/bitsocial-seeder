import assert from 'node:assert/strict'
import test from 'node:test'
import http from 'node:http'
import {createLogger} from '@pkcprotocol/pkc-logger'
import {DEFAULT_PROVIDERS} from '@bitsocial/bitsocial-cli/dist/common-utils/resolvers.js'
import {AllNameResolversFailedError} from '@bitsocial/pubsub-voting'
import {createNameResolvers, describeContestError} from '../lib/votes/name-resolvers.ts'
import type {NameResolver} from '@bitsocial/pubsub-voting'

// The seeder hands these resolvers to PubsubVoter unwrapped. That only works while
// pubsub-voting passes a `log` on every resolve call (it does since 0.7.16): a .bso resolver
// throws without one, no vote bundle could be verified, and the tally would stay empty.
test('votes name resolvers: a .bso resolver still rejects a call without a log', async () => {
  const [resolver]: any[] = createNameResolvers(['http://127.0.0.1:1'])
  await assert.rejects(() => resolver.resolve({name: 'example.bso'}), /"log" is required/)
  await resolver.destroy({log: createLogger().child({namespace: 'test'})})
})

test('votes name resolvers: the .bso resolvers fit pubsub-voting\'s NameResolver and work when called its way', async () => {
  const resolvers: NameResolver[] = createNameResolvers(['http://127.0.0.1:1', 'http://127.0.0.1:2'])
  assert.equal(resolvers.length, 2)
  assert.ok(resolvers.every(resolver => resolver.canResolve({name: 'example.bso'})))
  const log = createLogger().child({namespace: 'pubsub-voting:name-resolver:test'})
  // Unreachable provider: the call must fail on the network, not on a missing log.
  await assert.rejects(
    () => resolvers[0].resolve({name: 'example.bso', log, abortSignal: AbortSignal.timeout(3000)}),
    (error: any) => !/"log" is required/.test(String(error?.message))
  )
  await Promise.all(resolvers.map(resolver => resolver.destroy!({log})))
})

test('votes name resolvers: default to the bitsocial-cli provider list, in its order', async () => {
  const resolvers = createNameResolvers([])
  assert.deepEqual(resolvers.map(resolver => resolver.provider), DEFAULT_PROVIDERS)
})

test('votes name resolvers: a key never carries the API key of its RPC URL', async () => {
  const resolvers = createNameResolvers([
    'https://mainnet.infura.io/v3/SECRET1',
    'https://eth.drpc.org',
    'https://mainnet.infura.io/v3/SECRET2',
    'https://rpc.example/?apikey=SECRET3'
  ])
  const keys = resolvers.map(resolver => resolver.key)
  assert.ok(keys.every(key => !/SECRET/.test(key)), keys.join(' '))
  assert.equal(new Set(keys).size, keys.length, 'keys stay unique')
  assert.equal(keys[1], 'bso-https://eth.drpc.org')
  // the resolver still calls the full URL
  assert.equal(resolvers[0].provider, 'https://mainnet.infura.io/v3/SECRET1')
})

test('votes name resolvers: an all-resolvers-failed error is logged with each provider\'s reason, on one line, without URLs', async () => {
  const viemError: any = new Error('RPC Request failed.\n\nURL: https://mainnet.infura.io/v3/SECRET\nRequest body: {"method":"eth_call"}\n\nDetails: rate limited')
  viemError.shortMessage = 'RPC Request failed.'
  // a provider's reason can span lines; the log line must not
  viemError.details = 'rate limited\nby https://mainnet.infura.io/v3/SECRET'
  const error = new AllNameResolversFailedError('example.bso', {
    'bso-https://mainnet.infura.io/v3/SECRET': {provider: 'https://mainnet.infura.io', index: 0, error: viemError},
    'bso-https://eth.drpc.org': {provider: 'https://eth.drpc.org', index: 1, error: new Error('fetch failed\nsecond line')}
  } as any)
  const line = describeContestError(error)
  assert.equal(line, 'all 2 name resolvers failed for example.bso: https://mainnet.infura.io: RPC Request failed. (rate limited by https://mainnet.infura.io/…); https://eth.drpc.org: fetch failed')
})

test('votes name resolvers: any other contest error is logged by its message', async () => {
  assert.equal(describeContestError(new Error('boom')), 'boom')
})

test('votes name resolvers: the reason a real resolver gives for a rate-limited provider reaches the log line', async () => {
  // A real BsoResolver against a provider answering 429: bso-resolver overwrites the error's
  // `details` with an object, so the provider's words have to be found on a cause.
  const server = http.createServer((_request, response) => {
    response.writeHead(429, {'content-type': 'application/json'})
    response.end(JSON.stringify({message: 'rate limited'}))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const {port} = server.address() as {port: number}
  const urls = [`http://127.0.0.1:${port}/v3/SECRET1`, `http://127.0.0.1:${port}/v3/SECRET2`]
  const resolvers: any[] = createNameResolvers(urls)
  const log = createLogger().child({namespace: 'pubsub-voting:name-resolver:test'})
  try {
    const resolverErrors: any = {}
    for (const [index, resolver] of resolvers.entries()) {
      const error = await resolver.resolve({name: 'example.bso', log, abortSignal: AbortSignal.timeout(10000)}).then(() => undefined, (e: any) => e)
      assert.ok(error, 'the resolver fails')
      resolverErrors[resolver.key] = {provider: `http://127.0.0.1:${port}`, index, error}
    }
    const line = describeContestError(new AllNameResolversFailedError('example.bso', resolverErrors))
    assert.equal(line, `all 2 name resolvers failed for example.bso: http://127.0.0.1:${port}#1: HTTP request failed. (Too Many Requests); http://127.0.0.1:${port}#2: HTTP request failed. (Too Many Requests)`)
    assert.doesNotMatch(line, /SECRET|\n/)
  }
  finally {
    await Promise.all(resolvers.map(resolver => resolver.destroy({log})))
    await new Promise(resolve => server.close(resolve))
  }
})

// pubsub-voting 0.8.0 tests a community name's spelling with each resolver's normalize()
// before any lookup (bso-resolver 0.3 throws from resolve() for a name not in normalized
// form, which would otherwise read as an RPC outage), and its PubsubVoter constructor throws
// for a resolver without normalize(). The seeder's resolvers must provide it.
test('votes name resolvers: each resolver provides the normalize() pubsub-voting checks a name with', async () => {
  const resolvers = createNameResolvers(['http://127.0.0.1:1', 'http://127.0.0.1:2'])
  for (const resolver of resolvers) {
    assert.equal(typeof resolver.normalize, 'function')
    assert.equal(resolver.normalize({name: 'example.bso'}), 'example.bso')
    assert.equal(resolver.normalize({name: 'Memes.bso'}), 'memes.bso')
  }
})
