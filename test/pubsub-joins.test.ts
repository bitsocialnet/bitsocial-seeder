import assert from 'node:assert/strict'
import test from 'node:test'
import {setImmediate as flush} from 'node:timers/promises'
import {joinPubsubTopic, reconcilePubsubTopics, type PubsubJoins} from '../lib/community-subscriptions.ts'

const topic = 'shared-topic'
const community = {address: 'a.bso', pubsubTopic: topic}

const fixture = () => {
  const joined: PubsubJoins = {}
  const active = new Set<unknown>()
  const requests: {accept: () => void, fail: () => void, streamError: (fatal: boolean) => void}[] = []
  const pubsub: Parameters<typeof joinPubsubTopic>[2] = {
    // kubo-rpc-client registers each handler before its subscribe promise settles.
    subscribe: (_, handler, options) => new Promise<void>((resolve, reject) => {
      active.add(handler)
      requests.push({
        accept: resolve,
        streamError: fatal => {
          // The client passes a second argument at runtime, omitted by SubscribeOptions.
          const onError: ((error: Error, fatal: boolean) => void) | undefined = options?.onError
          onError?.(Error('stream error'), fatal)
          if (fatal) active.delete(handler)
        },
        fail: () => {
          active.delete(handler)
          reject(Error('subscribe failed'))
        }
      })
    }),
    unsubscribe: async (_, handler) => { active.delete(handler) }
  }
  const join = (entry: typeof community & {publicKey?: string} = community) => joinPubsubTopic(entry, joined, pubsub)
  const drop = () => {
    if (!joined[topic]) return
    const {unsubscribe} = joined[topic]
    delete joined[topic]
    return unsubscribe()
  }
  return {join, drop, joined, active, requests, pubsub}
}

test('a listing during registration must not replace the pending join', async () => {
  const {pubsub, joined, requests, active, drop} = fixture()
  const tick = () => reconcilePubsubTopics({communities: [community], joined, pubsub: {...pubsub, ls: async () => []}})
  await tick()
  await tick()
  assert.equal(requests.length, 1)
  requests[0].accept()
  await flush()
  await tick()
  assert.equal(requests.length, 2, 'a missing established stream must still rejoin')
  assert.equal(active.size, 1)
  await drop()
})

test('two aliases and a second tick share one pending Kubo subscription', async () => {
  const {join, drop, active, requests} = fixture()
  join()
  join({...community, publicKey: 'fixture-key'})
  await flush()
  join()
  for (const request of requests) request.accept()
  await flush()
  await drop()
  assert.equal(active.size, 0, 'removing the topic must release every stream')
  assert.equal(requests.length, 1)
})

test('dropping a pending join cancels it and its late failure leaves the new join alone', async () => {
  const {join, drop, active, requests, joined} = fixture()
  join()
  await drop()
  assert.equal(active.size, 0)
  join()
  requests[1].accept()
  await flush()
  requests[0].fail()
  await flush()
  assert.ok(joined[topic])
  await drop()
  assert.equal(active.size, 0)
})

test('a failed join is retried on the next tick', async () => {
  const {join, requests, active, drop} = fixture()
  join()
  requests[0].fail()
  await flush()
  join()
  requests[1].accept()
  await flush()
  assert.equal(active.size, 1)
  await drop()
  assert.equal(active.size, 0)
})

test('only a fatal stream error releases the current join', async () => {
  const {join, requests, active, drop} = fixture()
  const first = join()
  requests[0].accept()
  await first
  requests[0].streamError(false)
  await join()
  assert.equal(requests.length, 1, 'message errors leave the stream running')
  requests[0].streamError(true)
  const second = join()
  assert.equal(requests.length, 2)
  requests[1].accept()
  await second
  assert.equal(active.size, 1)
  await drop()
  assert.equal(active.size, 0)
})
