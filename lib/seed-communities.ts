import config from '../config.ts'
import {reconcileCommunitySubscriptions} from './community-subscriptions.ts'
import {getCommunityPubsubTopicRoutingPins} from './community-cids.ts'
import seederState from './seeder-state.ts'
import {kubo, kuboPubsub, pkc} from './bitsocial.ts'
import {db} from './db.ts'
import {
  pinOpQueue,
  pubsubRoutingQueue,
  enqueueRoutingProvideIfStale,
  retryExpiredPinJobs,
  handleCommunityUpdate,
  runOneWorker,
  makeProcessPinOp,
  makeProcessPubsubRoutingProvide
} from './seed-communities-core.ts'
import {communityLog, errorMessage, log} from './log.ts'

export {pinOpQueue, pubsubRoutingQueue}

const communityLogger = (community: any) => communityLog(community.publicKey, community.name, community.address)
const logCommunityError = (community: any, what: string) => (error: any) =>
  communityLogger(community).error(`${what} error: ${errorMessage(error)}`)

// Runtime-only handle map: communityKey → pkc-js community object. These are
// live network handles that don't make sense to persist; they're re-created
// each time the subscribe scheduler tick runs against a not-yet-subscribed
// community.
const communitiesUpdating: {[communityKey: string]: any} = {}
const pubsubTopicsJoined: {[pubsubTopic: string]: {community: any, unsubscribe: () => Promise<any>}} = {}

export const subscribeCommunitiesUpdates = async () => {
  retryExpiredPinJobs()
  const seeding = seederState.communitiesSeeding || []
  log.communities(`seeding ${seeding.length} communities`)
  await reconcileCommunitySubscriptions({
    seeding,
    updating: communitiesUpdating,
    createCommunity: lookup => pkc.createCommunity(lookup),
    onUpdate: handleCommunityUpdate,
    onError: (error: any) => log.communities.error(error)
  })
}

export const providePubsubTopicRoutingCids = async () => {
  for (const [communityKey, community] of Object.entries(communitiesUpdating)) {
    const now = Math.floor(Date.now() / 1000)
    const tx = db.transaction()
    try {
      for (const pin of getCommunityPubsubTopicRoutingPins(community)) {
        enqueueRoutingProvideIfStale(tx, communityKey, community.address, pin, now)
      }
      tx.commit()
    }
    catch (error) {
      tx.rollback()
      logCommunityError(community, 'queueing pubsub routing provides')(error)
    }
  }
}

export const joinPubsubTopics = async () => {
  const pubsubTopics = Object.values(communitiesUpdating).map(community => community.pubsubTopic)

  // Remove pubsub topics that no longer exist.
  for (const pubsubTopic in pubsubTopicsJoined) {
    if (!pubsubTopics.includes(pubsubTopic)) {
      const {community, unsubscribe} = pubsubTopicsJoined[pubsubTopic]
      unsubscribe().catch(logCommunityError(community, 'pubsub unsubscribe'))
      delete pubsubTopicsJoined[pubsubTopic]
      communityLogger(community)('unsubscribed pubsub')
    }
  }

  // Join pubsub topics.
  for (const community of Object.values(communitiesUpdating)) {
    const pubsubTopic = community.pubsubTopic
    if (!pubsubTopic || pubsubTopicsJoined[pubsubTopic]) {
      continue
    }
    const onMessage = () => {
      communityLogger(community)('new pubsub message')
    }
    const onError = (error: any) => {
      communityLogger(community).error('pubsub subscribe onError', error)
    }
    kuboPubsub.pubsub.subscribe(pubsubTopic, onMessage, {onError}).then(() => {
      communityLogger(community)('subscribed pubsub')
      const unsubscribe = () => kuboPubsub.pubsub.unsubscribe(pubsubTopic, onMessage)
      pubsubTopicsJoined[pubsubTopic] = {community, unsubscribe}
    }).catch(logCommunityError(community, 'pubsub subscribe'))
  }
}

const processPinOp = makeProcessPinOp(kubo)
const processPubsubRoutingProvide = makeProcessPubsubRoutingProvide(kubo)

export const spawnPinWorkers = (signal: AbortSignal) => {
  const concurrency = Math.max(1, Number(config.seeding.pinConcurrency) || 2)
  const workers = []
  for (let i = 0; i < concurrency; i++) {
    workers.push(runOneWorker(pinOpQueue, `pin-op-${i}`, signal, processPinOp))
    workers.push(runOneWorker(pubsubRoutingQueue, `pubsub-routing-${i}`, signal, processPubsubRoutingProvide))
  }
  return workers
}
