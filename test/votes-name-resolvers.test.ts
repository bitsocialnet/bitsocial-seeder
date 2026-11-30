import assert from 'node:assert/strict'
import test from 'node:test'
import {createLogger} from '@pkcprotocol/pkc-logger'
import {createBsoResolvers} from '@bitsocial/bitsocial-cli/dist/common-utils/resolvers.js'
import type {NameResolver} from '@bitsocial/pubsub-voting'

// The seeder hands these resolvers to PubsubVoter unwrapped. That only works while
// pubsub-voting passes a `log` on every resolve call (it does since 0.7.16): a .bso resolver
// throws without one, no vote bundle could be verified, and the tally would stay empty.
test('votes name resolvers: a .bso resolver still rejects a call without a log', async () => {
  const [resolver]: any[] = createBsoResolvers(['http://127.0.0.1:1'])
  await assert.rejects(() => resolver.resolve({name: 'example.bso'}), /"log" is required/)
  await resolver.destroy({log: createLogger().child({namespace: 'test'})})
})

test('votes name resolvers: the .bso resolvers fit pubsub-voting\'s NameResolver and work when called its way', async () => {
  const resolvers: NameResolver[] = createBsoResolvers(['http://127.0.0.1:1', 'http://127.0.0.1:2'])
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
