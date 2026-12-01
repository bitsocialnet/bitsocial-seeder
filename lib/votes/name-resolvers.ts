import {BsoResolver} from '@bitsocial/bso-resolver'
import {DEFAULT_PROVIDERS, redactProviderUrl, redactUrlsInText} from '@bitsocial/bitsocial-cli/dist/common-utils/resolvers.js'
import {errorMessage} from '../log.ts'

// The .bso name resolvers handed to pubsub-voting, one per RPC URL (bitsocial-cli's default
// provider list unless VOTES_ETH_RPC_URLS overrides). pubsub-voting asks them in this order
// and moves on to the next when one fails.
//
// A resolver's key is printed as it is: in the namespace of its log lines
// (`pubsub-voting:name-resolver:<key>`) and in pubsub-voting's failover trace line. An RPC
// URL can carry an API key in its path or query, so the key is built from the URL's origin
// only. Two URLs of one origin get `#2`, `#3` to stay distinct.
export const createNameResolvers = (urls: string[]) => {
  const providers = urls.length > 0 ? urls : DEFAULT_PROVIDERS
  const seen = new Map<string, number>()
  return providers.map(provider => {
    const label = `bso-${redactProviderUrl(provider)}`
    const count = (seen.get(label) || 0) + 1
    seen.set(label, count)
    return new BsoResolver({key: count === 1 ? label : `${label}#${count}`, provider})
  })
}

// Why one resolver failed, on one line and without the URL it called: a viem error's message
// is a multi-line dump of the whole request, and its short form and details say enough.
const resolverFailure = (error: any) => {
  const short = typeof error?.shortMessage === 'string' ? error.shortMessage : errorMessage(error).split('\n')[0]
  // Redacted before the parentheses go on: a URL ending the details would swallow the `)`.
  const details = typeof error?.details === 'string' && error.details !== '' ? ` (${redactUrlsInText(error.details)})` : ''
  return `${redactUrlsInText(short)}${details}`
}

// What to log for an error a contest emitted. When every resolver failed for a name,
// pubsub-voting's message only counts them and keeps the reasons on the error, so they are
// spelled out here, each under its provider's origin.
export const describeContestError = (error: any) => {
  const resolverErrors = error?.name === 'AllNameResolversFailedError' ? error.details?.resolverErrors : undefined
  if (!resolverErrors || typeof resolverErrors !== 'object') {
    return errorMessage(error)
  }
  const failures = Object.values(resolverErrors).map((entry: any) => `${redactUrlsInText(String(entry?.provider))}: ${resolverFailure(entry?.error)}`)
  return `all ${failures.length} name resolvers failed for ${error.details.name}: ${failures.join('; ')}`
}
