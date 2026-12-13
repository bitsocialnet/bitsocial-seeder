import {BsoResolver, normalizeBsoName} from '@bitsocial/bso-resolver'
import {DEFAULT_PROVIDERS, redactProviderUrl, redactUrlsInText} from '@bitsocial/bitsocial-cli/dist/common-utils/resolvers.js'
import {errorMessage} from '../log.ts'

const isNormalizedName = (name: string) => {
  try {
    return normalizeBsoName({name}) === name
  }
  catch {
    // A name with a character ENS normalization forbids has no normalized spelling.
    return false
  }
}

// Since bso-resolver 0.3.0, resolve() throws for a .bso name that is not in normalized form
// ("Memes.bso"). pubsub-voting (0.7.17) does not test the spelling first, so when every
// resolver throws it takes the name for an RPC outage: it marks each healthy RPC failed and
// re-queues the vote with backoff instead of dropping it. Refusing the name in canResolve, as
// pkc-js does before any lookup, makes pubsub-voting drop the vote as one no resolver handles
// (an uncached `ignore`), and no RPC is called.
class NormalizedBsoResolver extends BsoResolver {
  override canResolve({name}: {name: string}) {
    return super.canResolve({name}) && isNormalizedName(name)
  }
}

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
    return new NormalizedBsoResolver({key: count === 1 ? label : `${label}#${count}`, provider})
  })
}

// The provider's own words for a failure ("Too Many Requests", "rate limit exceeded"). viem
// keeps them in a string `details`; bso-resolver replaces that field on the outermost error
// with an object describing the lookup, so the string is found on one of the causes.
const providerDetails = (error: any) => {
  for (let current = error, depth = 0; current && depth < 5; current = current.cause, depth++) {
    if (typeof current.details === 'string' && current.details !== '') {
      return current.details
    }
  }
}

// Why one resolver failed, on one line and without the URL it called: a viem error's message
// is a multi-line dump of the whole request, and its short form and details say enough.
const oneLine = (text: string) => redactUrlsInText(text.replace(/\s+/g, ' ').trim())

const resolverFailure = (error: any) => {
  const short = oneLine(typeof error?.shortMessage === 'string' ? error.shortMessage : errorMessage(error).split('\n')[0])
  const details = oneLine(providerDetails(error) || '')
  // Redacted before the parentheses go on: a URL ending the details would swallow the `)`.
  return `${short}${details && details !== short ? ` (${details})` : ''}`
}

// What to log for an error a contest emitted. When every resolver failed for a name,
// pubsub-voting's message only counts them and keeps the reasons on the error, so they are
// spelled out here, each under its provider's origin.
export const describeContestError = (error: any) => {
  const resolverErrors = error?.name === 'AllNameResolversFailedError' ? error.details?.resolverErrors : undefined
  if (!resolverErrors || typeof resolverErrors !== 'object') {
    return errorMessage(error)
  }
  const entries: any[] = Object.values(resolverErrors)
  const labels = entries.map(entry => redactUrlsInText(String(entry?.provider)))
  const failures = entries.map((entry, i) => {
    // Two resolvers of one origin are told apart by their position in VOTES_ETH_RPC_URLS.
    const position = labels.indexOf(labels[i]) !== labels.lastIndexOf(labels[i]) ? `#${Number(entry?.index) + 1}` : ''
    return `${labels[i]}${position}: ${resolverFailure(entry?.error)}`
  })
  return `all ${failures.length} name resolvers failed for ${error.details.name}: ${failures.join('; ')}`
}
