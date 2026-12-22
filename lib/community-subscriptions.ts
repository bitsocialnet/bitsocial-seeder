import type {KuboRPCClient} from 'kubo-rpc-client'
import {communityLog, errorMessage} from './log.ts'
import {getCommunityKey, getCommunityLookup} from './utils.ts'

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
    if (updating[key]) return
    try {
      const community = await createCommunity(getCommunityLookup(entry))
      updating[key] = community
      community.on('update', () => {
        if (updating[key] !== community) return
        try { onUpdate(community, key) } catch (error) { onError(error) }
      })
      await community.update()
    }
    catch (error) { onError(error) }
  }))
}

export type PubsubJoins = Record<string, {community: any, unsubscribe: () => Promise<void>}>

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
  const join = {community, unsubscribe: () => pubsub.unsubscribe(pubsubTopic, onMessage)}
  joined[pubsubTopic] = join
  try {
    await pubsub.subscribe(pubsubTopic, onMessage, {onError})
    if (joined[pubsubTopic] === join) log('subscribed pubsub')
  }
  catch (error) {
    // Unsubscribing while the request is pending can reject it after the topic was rejoined.
    if (joined[pubsubTopic] !== join) return
    delete joined[pubsubTopic]
    log.error(`pubsub subscribe error: ${errorMessage(error)}`)
  }
}
