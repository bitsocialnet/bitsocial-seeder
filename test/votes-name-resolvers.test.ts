import assert from 'node:assert/strict'
import test from 'node:test'
import {BsoResolver} from '@bitsocial/bso-resolver'
import {createVotesNameResolvers} from '../lib/votes/name-resolvers.ts'

test('votes name resolvers: a real BsoResolver rejects a call without a log, which is how pubsub-voting calls it', async () => {
  const resolver: any = new BsoResolver({key: 'bso-test', provider: 'http://127.0.0.1:1'})
  await assert.rejects(() => resolver.resolve({name: 'example.bso'}), /"log" is required/)
})

test('votes name resolvers: the wrapper supplies the log on resolve and destroy and keeps the rest', async () => {
  const calls: any[] = []
  const fake = {
    key: 'bso-fake',
    provider: 'fake',
    canResolve: ({name}: {name: string}) => name.endsWith('.bso'),
    resolve: async (opts: any) => {
      calls.push(['resolve', opts])
      return {publicKey: 'key'}
    },
    destroy: async (opts: any) => {
      calls.push(['destroy', opts])
    }
  }
  const log = () => {}
  const urls: string[][] = []
  const [wrapped] = createVotesNameResolvers(['https://rpc.example'], {
    createResolvers: providers => {
      urls.push(providers)
      return [fake]
    },
    log
  })

  assert.deepEqual(urls, [['https://rpc.example']])
  assert.equal(wrapped.key, 'bso-fake')
  assert.equal(wrapped.provider, 'fake')
  assert.equal(wrapped.canResolve({name: 'example.bso'}), true)
  assert.equal(wrapped.canResolve({name: 'example.eth'}), false)

  const abortSignal = new AbortController().signal
  assert.deepEqual(await wrapped.resolve({name: 'example.bso', abortSignal}), {publicKey: 'key'})
  await wrapped.destroy!()
  assert.deepEqual(calls, [
    ['resolve', {name: 'example.bso', abortSignal, log}],
    ['destroy', {log}]
  ])
})

test('votes name resolvers: the default wrapper builds one resolver per provider with a usable log', async () => {
  const resolvers = createVotesNameResolvers(['http://127.0.0.1:1', 'http://127.0.0.1:2'])
  assert.equal(resolvers.length, 2)
  assert.ok(resolvers.every(resolver => resolver.canResolve({name: 'example.bso'})))
  // Unreachable provider: the call must fail on the network, not on a missing log.
  await assert.rejects(
    () => resolvers[0].resolve({name: 'example.bso', abortSignal: AbortSignal.timeout(3000)}),
    (error: any) => !/"log" is required/.test(String(error?.message))
  )
  await Promise.all(resolvers.map(resolver => resolver.destroy!()))
})
