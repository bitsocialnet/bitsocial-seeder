import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

test('re-upgrade adopts a rollback writer’s live add without reviving superseded work', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seeder-rollback-'))
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}))
  const boot = (script: string) => {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict'
      const {db} = await import('./lib/db.ts')
      ${script}
      db.close()
    `], {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: {...process.env, SEEDER_DB_PATH: path.join(dir, 'seeder.db')},
      encoding: 'utf8'
    })
    assert.equal(result.status, 0, result.stderr)
  }
  boot(`
    const {handleCommunityUpdate, pinOpQueue, makeProcessPinOp} = await import('./lib/seed-communities-core.ts')
    handleCommunityUpdate({address: 'a', updateCid: 'stale'}, 'a')
    pinOpQueue.claimOne('first').retry(60)
    handleCommunityUpdate({address: 'a'}, 'a')
    const removal = pinOpQueue.claimOne('second')
    await makeProcessPinOp({pin: {rm: async () => {}}})(removal)
    removal.ack()
  `)
  boot(`
    const queue = db.queue('pin-op', {maxAttempts: 3, visibilityTimeoutS: 600})
    db.query("INSERT INTO community_pins VALUES ('b', 'fresh', 'update', 1)")
    queue.enqueue({op: 'add', cid: 'fresh', communityKey: 'b'})
  `)
  boot(`
    const {pinOpQueue, makeProcessPinOp} = await import('./lib/seed-communities-core.ts')
    assert.deepEqual(db.query('SELECT cid FROM pending_pin_jobs'), [{cid: 'fresh'}])
    const added = []
    const add = pinOpQueue.claimOne('after')
    await makeProcessPinOp({pin: {add: async cid => added.push(cid)}})(add)
    add.ack()
    assert.deepEqual(added, ['fresh'])
  `)
  boot(`
    await import('./lib/seed-communities-core.ts')
    assert.deepEqual(db.query('SELECT cid FROM pending_pin_jobs'), [])
  `)
})

test('a returning legacy owner restores unchanged content and a shared topic once', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seeder-return-'))
  process.env.SEEDER_DB_PATH = path.join(dir, 'seeder.db')
  process.env.SEEDER_STATE_PATH = path.join(dir, 'state.json')

  // Before upgrade, the last selected co-owner unpinned these CIDs while
  // the stopped community's tracking rows and routing throttle survived.
  const old = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const {db} = await import('./lib/db.ts')
    db.query("INSERT INTO communities VALUES ('active', 'active', NULL, '{}', 1, 1)")
    db.query("INSERT INTO community_pins VALUES ('active', 'unchanged', 'update', 1)")
    db.query("INSERT INTO community_pins VALUES ('returning', 'page', 'page hot', 1)")
    db.query("INSERT INTO community_pins VALUES ('returning', 'slow', 'page new', 1)")
    const queue = db.queue('pin-op', {maxAttempts: 3, visibilityTimeoutS: 600})
    queue.enqueue({op: 'add', cid: 'slow', communityKey: 'returning'})
    queue.claimOne('previous')
    db.query("INSERT INTO community_pins VALUES ('returning', 'topic', 'pubsub topic routing', 1)")
    db.query("INSERT INTO pubsub_routing_provides VALUES ('returning', 'topic', unixepoch())")
    db.close()
  `], {cwd: path.resolve(import.meta.dirname, '..'), encoding: 'utf8'})
  assert.equal(old.status, 0, old.stderr)

  // Startup discovery updates the selection before the lazy worker import.
  const {default: state} = await import('../lib/seeder-state.ts')
  const {db} = await import('../lib/db.ts')
  t.after(() => {
    db.close()
    fs.rmSync(dir, {recursive: true, force: true})
  })
  state.communitiesSeeding = [{address: 'active'}, {address: 'returning'}]
  const {handleCommunityUpdate, pinOpQueue, pubsubRoutingQueue, makeProcessPinOp, makeProcessPubsubRoutingProvide} =
    await import('../lib/seed-communities-core.ts')
  handleCommunityUpdate({address: 'active', updateCid: 'unchanged'}, 'active')
  assert.equal(pinOpQueue.claimOne('test'), null)
  const returning = () => handleCommunityUpdate({
    address: 'returning', posts: {pageCids: {hot: 'page', new: 'slow'}}, pubsubTopic: 'shared', pubsubTopicRoutingCid: 'topic'
  }, 'returning')
  returning()
  const content = pinOpQueue.claimOne('test')
  const routing = pubsubRoutingQueue.claimOne('test')
  assert.ok(content)
  assert.ok(routing)
  const pins: string[] = []
  const kubo = {
    block: {put: async () => 'topic'},
    pin: {add: async (cid: string) => { pins.push(cid) }},
    routing: {provide: async function* () {}}
  }
  await makeProcessPinOp(kubo)(content)
  assert.ok(content.ack())
  await makeProcessPubsubRoutingProvide(kubo)(routing)
  assert.ok(routing.ack())
  assert.deepEqual(pins, ['page', 'topic'])
  returning()
  assert.equal(pinOpQueue.claimOne('test'), null)
  assert.equal(pubsubRoutingQueue.claimOne('test'), null)
})
