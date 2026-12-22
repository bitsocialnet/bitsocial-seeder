import type {KuboRPCClient} from 'kubo-rpc-client'
import {communityLog, errorMessage, log} from './log.ts'
import {getCommunityKey, getCommunityLookup} from './utils.ts'

const topicLog = (community: any) => communityLog(community.publicKey, community.name, community.address)
const logErrorMessage = (community: any) => (error: any) => topicLog(community).error(`pubsub unsubscribe error: ${errorMessage(error)}`)

// The scheduler awaits each tick: finish stops and creations before it can retry.
export const reconcileCommunitySubscriptions = async ({seeding, updating, createCommunity, onUpdate, onError}: {
  seeding: any[]
  updating: {[key: string]: any}
  createCommunity: (lookup: any) => Promise<any>
  onUpdate: (community: any, key: string) => void
  onError: (error: any) => void
}) => {
  const desired = new Set(seeding.map(getCommunityKey))
  for (const [key, community] of Object.entries(updating)) {
    if (desired.has(key)) continue
    // If stopping fails, retain the handle and retry before adding replacements.
    await community.stop()
    delete updating[key]
  }
  await Promise.all(seeding.map(async entry => {
    const key = getCommunityKey(entry)
    const registered = updating[key]
    // A stopped pkc-js community gets no more updates, and pkc-js can stop one on its own after
    // update() resolved (it stops a community whose subscribe-time replay throws). Replace it
    // like one whose update() failed; it needs no stop() of ours.
    if (registered?.state === 'stopped') {
      delete updating[key]
      communityLog(registered.publicKey, registered.name, registered.address, key)('community stopped, subscribing again')
    }
    else if (registered) return
    let community: any
    try {
      community = await createCommunity(getCommunityLookup(entry))
      updating[key] = community
      community.on('update', () => {
        if (updating[key] !== community) return
        try { onUpdate(community, key) } catch (error) { onError(error) }
      })
      await community.update()
    }
    catch (error) {
      onError(error)
      // pkc-js stops a community whose update() rejects, so a handle kept here would be
      // skipped above on every later tick. Drop it so the next tick subscribes afresh; the
      // stop is best-effort, since the failed update() never left a subscription behind.
      if (community && updating[key] === community) {
        delete updating[key]
        try { await community.stop() } catch (stopError) { onError(stopError) }
      }
    }
  }))
}

// The pubsub tick's join loop, with the Kubo pubsub client injected so it runs without a daemon.
export const reconcilePubsubTopics = async ({communities, joined, pubsub, lsTimeoutMs = 30_000}: {
  communities: any[]
  joined: PubsubJoins
  pubsub: Pick<KuboRPCClient['pubsub'], 'subscribe' | 'unsubscribe' | 'ls'>
  lsTimeoutMs?: number
}) => {
  const pubsubTopics = communities.map(community => community.pubsubTopic)

  // Remove pubsub topics that no longer exist.
  for (const pubsubTopic in joined) {
    if (!pubsubTopics.includes(pubsubTopic)) {
      const {community, unsubscribe} = joined[pubsubTopic]
      unsubscribe().catch(logErrorMessage(community))
      delete joined[pubsubTopic]
      topicLog(community)('unsubscribed pubsub')
    }
  }

  // Kubo forgets its subscriptions on restart, and an HTTP stream can end silently.
  // Check only streams established before the listing started. A pending handler may
  // still be registering, or finish while ls() is in flight.
  // kubo-rpc-client sets no timeout of its own, and this tick is awaited by the only pubsub
  // worker, so a wedged Kubo must not hold it: a timed-out ls counts as a failed one.
  const established = Object.entries(joined).filter(([, join]) => !join.pending)
  if (established.length) {
    let kuboTopics: Set<string> | undefined
    try {
      kuboTopics = new Set(await pubsub.ls({signal: AbortSignal.timeout(lsTimeoutMs)}))
    }
    catch (error) {
      log.communities.error(`pubsub ls error: ${errorMessage(error)}`)
    }
    for (const [pubsubTopic, join] of established) {
      if (!kuboTopics || kuboTopics.has(pubsubTopic) || joined[pubsubTopic] !== join) {
        continue
      }
      const {community, unsubscribe} = join
      unsubscribe().catch(logErrorMessage(community))
      delete joined[pubsubTopic]
      topicLog(community)('pubsub topic no longer joined on kubo, joining again')
    }
  }

  for (const community of communities) {
    void joinPubsubTopic(community, joined, pubsub)
  }
}

export type PubsubJoins = Record<string, {community: any, pending: boolean, unsubscribe: () => Promise<void>}>

export const joinPubsubTopic = async (community: any, joined: PubsubJoins, pubsub: Pick<KuboRPCClient['pubsub'], 'subscribe' | 'unsubscribe'>) => {
  const {pubsubTopic} = community
  if (!pubsubTopic || joined[pubsubTopic]) return
  const log = communityLog(community.publicKey, community.name, community.address)
  const onMessage = () => log('new pubsub message')
  const onError = (error: Error, fatal?: boolean) => {
    log.error('pubsub subscribe onError', error)
    // Kubo drops the handler after a fatal read error. A malformed message
    // leaves the stream open, and an old stream must not release its replacement.
    if (fatal && joined[pubsubTopic] === join) delete joined[pubsubTopic]
  }

  // kubo-rpc-client registers the handler before subscribe() resolves. Track it now so a
  // second community or a queued tick can't open another stream and lose the first handle.
  const join = {community, pending: true, unsubscribe: () => pubsub.unsubscribe(pubsubTopic, onMessage)}
  joined[pubsubTopic] = join
  try {
    await pubsub.subscribe(pubsubTopic, onMessage, {onError})
    join.pending = false
    if (joined[pubsubTopic] === join) log('subscribed pubsub')
  }
  catch (error) {
    // Unsubscribing while the request is pending can reject it after the topic was rejoined.
    if (joined[pubsubTopic] !== join) return
    delete joined[pubsubTopic]
    log.error(`pubsub subscribe error: ${errorMessage(error)}`)
  }
}
