import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {FsDatastore} from 'datastore-fs'
import {Key} from 'interface-datastore'
import {VotesDatastore} from '../lib/votes/datastore.ts'

const bytes = (text: string) => new TextEncoder().encode(text)
const keysOf = async (results: AsyncIterable<any> | Iterable<any>) => {
  const keys: string[] = []
  for await (const result of results) keys.push((result.key ?? result).toString())
  return keys.sort()
}

test('VotesDatastore keeps peer records in memory and everything else on disk', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'votes-datastore-'))
  try {
    // A datastore from an earlier version, with peers on disk.
    const old = new FsDatastore(dir)
    await old.open()
    await old.put(new Key('/info/certificate'), bytes('certificate'))
    await old.put(new Key('/peers/old'), bytes('old'))

    const store = new VotesDatastore(dir, {maxPeers: 2})
    await store.open()
    assert.equal(fs.existsSync(path.join(dir, 'peers')), false)
    assert.deepEqual(new Uint8Array(await store.get(new Key('/info/certificate'))), bytes('certificate'))

    await store.put(new Key('/peers/a'), bytes('a'))
    await store.put(new Key('/peers/b'), bytes('b'))
    assert.deepEqual(await store.get(new Key('/peers/a')), bytes('a'))
    assert.equal(fs.existsSync(path.join(dir, 'peers')), false)

    // Reading `a` made `b` the least recently used record.
    await store.put(new Key('/peers/c'), bytes('c'))
    assert.equal(await store.has(new Key('/peers/b')), false)
    await assert.rejects(store.get(new Key('/peers/b')), {name: 'NotFoundError'})

    assert.deepEqual(await keysOf(store.query({prefix: '/peers/'})), ['/peers/a', '/peers/c'])
    assert.deepEqual(await keysOf(store.queryKeys({prefix: '/info'})), ['/info/certificate'])
    assert.deepEqual(await keysOf(store.queryKeys({})), ['/info/certificate', '/peers/a', '/peers/c'])

    await store.delete(new Key('/peers/a'))
    assert.equal(await store.has(new Key('/peers/a')), false)
  }
  finally {
    fs.rmSync(dir, {recursive: true, force: true})
  }
})
