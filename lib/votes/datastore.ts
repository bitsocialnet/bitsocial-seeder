import fs from 'fs/promises'
import path from 'path'
import {FsDatastore} from 'datastore-fs'

const PEER_PREFIX = '/peers/'

// libp2p keeps three kinds of records in one datastore: the AutoTLS certificate, the keychain,
// and the peer store. Only the first two have to survive a restart. The peer store is rewritten
// on every gossipsub mesh change (gossipsub tags the peer once per topic, and a directory has
// dozens of topics), so on disk it cost a busy seeder a large part of its CPU and left one file
// behind for every browser that ever connected. It lives in memory here, and everything else
// still goes to disk.
//
// Peer ids are free, so the memory is bounded: past `maxPeers` the least recently used record is
// dropped. libp2p treats a missing record as an unknown peer and writes a new one.
export class VotesDatastore extends FsDatastore {
  #peers = new Map<string, {key: any, value: Uint8Array}>()
  #maxPeers: number

  constructor(location: string, {maxPeers = 20_000}: {maxPeers?: number} = {}) {
    super(location)
    this.#maxPeers = maxPeers
  }

  // Peer files written by earlier versions are never read again.
  async open() {
    await super.open()
    await fs.rm(path.join(this.path, PEER_PREFIX), {recursive: true, force: true})
  }

  async put(key: any, value: Uint8Array, options?: any) {
    const id = key.toString()
    if (!id.startsWith(PEER_PREFIX)) return super.put(key, value, options)
    this.#peers.delete(id)
    this.#peers.set(id, {key, value})
    if (this.#peers.size > this.#maxPeers) {
      this.#peers.delete(this.#peers.keys().next().value!)
    }
    return key
  }

  async get(key: any, options?: any) {
    const id = key.toString()
    if (!id.startsWith(PEER_PREFIX)) return super.get(key, options)
    const record = this.#peers.get(id)
    // libp2p tells a missing record from a failed read by this name.
    if (!record) throw Object.assign(new Error(`No peer record for ${id}`), {name: 'NotFoundError'})
    this.#peers.delete(id)
    this.#peers.set(id, record)
    return record.value
  }

  async has(key: any, options?: any) {
    const id = key.toString()
    return id.startsWith(PEER_PREFIX) ? this.#peers.has(id) : super.has(key, options)
  }

  async delete(key: any, options?: any) {
    const id = key.toString()
    if (!id.startsWith(PEER_PREFIX)) return super.delete(key, options)
    this.#peers.delete(id)
  }

  // FsDatastore answers both query() and queryKeys() from these two, then applies the prefix,
  // filters, order and limit itself.
  async *_all(query: any, options?: any): AsyncGenerator<any> {
    yield* [...this.#peers.values()]
    if (!query.prefix?.startsWith(PEER_PREFIX)) yield* super._all(query, options)
  }

  async *_allKeys(query: any, options?: any): AsyncGenerator<any> {
    for (const {key} of [...this.#peers.values()]) yield key
    if (!query.prefix?.startsWith(PEER_PREFIX)) yield* super._allKeys(query, options)
  }
}
