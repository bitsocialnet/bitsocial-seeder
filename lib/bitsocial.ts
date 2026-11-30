import config from '../config.ts'
const pubsubKuboRpcUrl = config.pubsubKuboRpcUrl || config.kuboRpcUrl
import {create as createKubo} from 'kubo-rpc-client'
import {Agent as HttpsAgent} from 'https'
import {Agent as HttpAgent} from 'http'
import PKC from '@pkcprotocol/pkc-js'
import {errorMessage, log, rootLogger} from './log.ts'

const pkc = await PKC({
  pkcRpcClientsOptions: [config.pkcRpcUrl],
  // pkc-js logs into the seeder's root, under its own pkc-js:* namespaces.
  logger: {instance: rootLogger}
})
pkc.on('error', error => {
  log.daemon.error(`pkc rpc error: ${errorMessage(error)}`)
})

const Agent = config.kuboRpcUrl?.startsWith('https') ? HttpsAgent : HttpAgent
const kubo = await createKubo({
  url: config.kuboRpcUrl,
  agent: new Agent({keepAlive: true, maxSockets: Infinity})
})
const kuboPubsub = await createKubo({
  url: pubsubKuboRpcUrl,
  agent: new Agent({keepAlive: true, maxSockets: Infinity})
})

export {
  kubo,
  kuboPubsub,
  pkc,
  pubsubKuboRpcUrl
}
