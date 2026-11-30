import Logger from '@pkcprotocol/pkc-logger'
import {createBsoResolvers} from '@bitsocial/bitsocial-cli/dist/common-utils/resolvers.js'
import type {NameResolver} from '@bitsocial/pubsub-voting'

// The same .bso resolvers the daemon's pkc-js uses (bitsocial-cli's default provider list
// unless VOTES_ETH_RPC_URLS overrides).
//
// bso-resolver 0.1.0 throws `resolve(): "log" is required` when called without a logger
// (pkc-js 0.0.165 made it mandatory for name resolvers), and pubsub-voting calls
// resolve({name}) with none. Unwrapped, every name resolution would throw, no vote bundle
// could be verified, and the tally would silently stay empty. The wrapper supplies the log.
export const createVotesNameResolvers = (
  ethRpcUrls: string[],
  {createResolvers = createBsoResolvers, log = Logger({namespace: 'bitsocial-seeder:votes:name-resolver'})}: {createResolvers?: (providers: string[]) => any[], log?: unknown} = {}
): NameResolver[] => createResolvers(ethRpcUrls).map(resolver => ({
  key: resolver.key,
  provider: resolver.provider,
  canResolve: opts => resolver.canResolve(opts),
  resolve: opts => resolver.resolve({...opts, log}),
  destroy: () => resolver.destroy({log})
}))
