import assert from 'node:assert/strict';
import { database, window } from './fixtures/store-product-reset.mjs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { beginsStoreProductReset, prepareStoreProductResetProof, storeKeyMigration, verifyStoreProductResetProof } from '../dev/acceptance-store-product-reset.mjs';

test('store reset projects target rows while preserving each order, configuration, upstream state and media', t => {
  const old=database(t,false);
  const proof=prepareStoreProductResetProof(old.mysql);
  assert.deepEqual(proof.releasedMedia,['1']);
  assert.equal(proof.tables.store_finished_products.count,0);
  assert.equal(proof.tables.catalog_spec_tasks.count,1);
  const candidate=database(t,true);
  verifyStoreProductResetProof(candidate.mysql,proof,window);
  for (const [sql,table] of [
    ['UPDATE orders SET amount=199','orders'],
    ["UPDATE store_categories SET name='other'","store_categories"],
    ['DELETE FROM product_state_activity','product_state_activity'],
    ['UPDATE catalog_spec_tasks SET sku_id=8','catalog_spec_tasks'],
    ['INSERT INTO store_selection_items VALUES(9)','store_selection_items'],
    ['DELETE FROM media_references','media_references'],
    ["UPDATE media_assets SET unreferenced_since='2026-12-10 10:00:03' WHERE id=1",'media_assets'],
    ["UPDATE media_assets SET unreferenced_since='2026-12-10 10:00:01' WHERE id=2",'media_assets'],
    ["UPDATE media_assets SET updated_at='wrong' WHERE id=1",'media_assets'],
    ["UPDATE flyway_schema_history SET version='184' WHERE installed_rank=88",'flyway_schema_history'],
  ]) {
    candidate.db.exec('SAVEPOINT changed;'+sql);
    assert.throws(()=>verifyStoreProductResetProof(candidate.mysql,proof,window),new RegExp(table));
    candidate.db.exec('ROLLBACK TO changed; RELEASE changed');
  }
});


test('reset rehearsal requires explicit consent, an unapplied V186, and the candidate migration', t => {
  const stage=mkdtempSync(join(tmpdir(),'zdm-store-key-gate-'));
  t.after(()=>rmSync(stage,{recursive:true,force:true}));
  assert.equal(beginsStoreProductReset(stage,()=> '0',{storeProductReset:true}),false);
  mkdirSync(dirname(join(stage,storeKeyMigration)),{recursive:true});
  writeFileSync(join(stage,storeKeyMigration),'fixture');
  assert.equal(beginsStoreProductReset(stage,()=> '0',{}),false);
  assert.equal(beginsStoreProductReset(stage,()=> '1',{storeProductReset:true}),false);
  assert.equal(beginsStoreProductReset(stage,()=> '0',{storeProductReset:true}),true);
});

test('an invalid reset time window cannot be used to verify migrated data', t => {
  const proof=prepareStoreProductResetProof(database(t,false).mysql);
  assert.throws(()=>verifyStoreProductResetProof(database(t,true).mysql,proof,{start:window.end,end:window.start}),/时间/);
});

test('partial digest output cannot masquerade as a complete snapshot', t => {
  const {mysql}=database(t,false);
  assert.throws(()=>prepareStoreProductResetProof(query =>
    query.includes('ORDER BY row_digest') && query.includes('FROM \`orders\`') ? '' : mysql(query)),/截断/);
});

test('a long affected-media list is partitioned, preserving assets outside every affected range', t => {
  const old=database(t,false), current=database(t,true);
  for (let id=6;id<610;id+=2) {
    old.db.prepare("INSERT INTO media_assets VALUES(?,NULL,'keep')").run(id);
    old.db.prepare("INSERT INTO media_references VALUES(?,?,'STORE_FINISHED_INVALIDATION','HISTORY')").run(id,id);
    current.db.prepare("INSERT INTO media_assets VALUES(?,?,'keep')").run(id,window.start);
    for (const db of [old.db,current.db]) db.prepare("INSERT INTO media_assets VALUES(?,NULL,'keep')").run(id+1);
  }
  const proof=prepareStoreProductResetProof(old.mysql);
  verifyStoreProductResetProof(current.mysql,proof,window);
  current.db.exec("UPDATE media_assets SET unreferenced_since='2026-12-10 10:00:01' WHERE id=606");
  assert.throws(()=>verifyStoreProductResetProof(current.mysql,proof,window),/media_assets/);
  current.db.prepare('UPDATE media_assets SET unreferenced_since=? WHERE id=606').run(window.start);
  current.db.exec("UPDATE media_assets SET unreferenced_since='2026-12-10 10:00:01' WHERE id=605");
  assert.throws(()=>verifyStoreProductResetProof(current.mysql,proof,window),/media_assets/);
});

test('incomplete enumeration cannot hide an unrelated table from the baseline', t => {
  const {mysql}=database(t,false);
  assert.throws(()=>prepareStoreProductResetProof(query=> {
    const result=mysql(query);
    return query.startsWith('SELECT c.table_name,c.column_name') ? result.split('\n').slice(0,-1).join('\n') : result;
  }),/表或字段清单不完整/);
});

test('the applied Flyway row must belong to this exact new SQL migration', t => {
  const proof=prepareStoreProductResetProof(database(t,false).mysql);
  const candidate=database(t,true);
  for (const assignment of ["script='V186__other.sql'", 'checksum=NULL', 'installed_rank=500', 'success=0']) {
    candidate.db.exec('SAVEPOINT invalid; UPDATE flyway_schema_history SET '+assignment+' WHERE version=\'186\'');
    assert.throws(()=>verifyStoreProductResetProof(candidate.mysql,proof,window), /V186 SQL/);
    candidate.db.exec('ROLLBACK TO invalid; RELEASE invalid');
  }
});
