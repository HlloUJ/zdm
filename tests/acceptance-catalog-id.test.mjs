import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beginsCatalogCutover, catalogMigration, mappingValues, projectCatalogIds } from '../dev/acceptance-catalog-id.mjs';

test('only the approved first-time migration can use the independent projection', t => {
  const dir = mkdtempSync(join(tmpdir(),'catalog-proof-test-'));
  t.after(() => rmSync(dir,{force:true,recursive:true}));
  assert.equal(beginsCatalogCutover(dir,() => {throw Error('unexpected SQL');}),false);
  for (const name of [catalogMigration,'backend/src/main/resources/db/migration/V176__catalog_id_migration_map.sql']) {
    mkdirSync(dirname(join(dir,name)),{recursive:true});
    writeFileSync(join(dir,name),'fixture');
  }
  assert.equal(beginsCatalogCutover(dir,()=>'0'),true);
  assert.equal(beginsCatalogCutover(dir,()=>'1'),false);
  assert.equal(beginsCatalogCutover(dir,sql=>sql.includes('information_schema')?'1':'0'),false);
});

test('rejects a wrong type, unsafe SQL input, incomplete application or invalid minute source', () => {
  assert.deepEqual(mappingValues('2\t12\t299336452007\toriginal\t1'),["(2,12,299336452007,'original')"]);
  for (const row of ['1\t12\t299336452007\toriginal\t1','2\t12;\t299336452007\toriginal\t1',
    '2\t12\t299336452007\tunknown\t1','2\t12\t299336452007\toriginal\t0'])
    assert.throws(()=>mappingValues(row),/无效/);
});

function boundaries(bad = '', bundles = false) {
  const sql = [];
  const actual = q => {
    if (q.includes('flyway_schema_history')) return '2';
    if (q.startsWith('SELECT type_code')) return '1\t12\t299336451006\toriginal\t1\n2\t12\t299336452006\toriginal\t1';
    if (q.includes('original_order')) return bad==='order'?'1':'0';
    throw Error(q);
  };
  const reference = q => {
    sql.push(q);
    if (q.includes("table_name='store_bundle_members'")) return bundles?'1':'0';
    if (q.startsWith('SELECT DISTINCT b.bundle_id')) return '81';
    if (q.startsWith('SELECT b.member_type')) return 'service\t12\t299336453006\nfinished\t3\t3';
    if (q.startsWith('SELECT member_signature')) return bad==='signature'?'wrong signature':
      createHash('sha256').update('finished:3,service:12').digest('hex');
    if (q.includes('information_schema.columns')) return 'finished_products\nmedia_references';
    if (q.startsWith('SELECT COALESCE(MAX')) return '1';
    if (q.startsWith('SELECT COUNT')) return bad && q.includes(bad)?'1':'0';
    return '';
  };
  return {run:()=>projectCatalogIds(reference,actual,29933645,29933646),sql};
}

test('coverage includes virtual links and preserves the store listing and log identities', () => {
  const f=boundaries(); f.run();
  const cutover=f.sql.at(-1);
  assert.match(cutover,/store_finished_operation_logs t JOIN .*SET t\.finished_product_id=m\.new_id/);
  assert.match(cutover,/SET t\.business_id=m\.new_id,t\.updated_at=t\.updated_at WHERE t\.business_domain='STORE_SERVICE_IMAGE'/);
  assert.match(cutover,/\$\.skus\[0\]\.skuId/);
  assert.match(cutover,/\$\.variants\[0\]\.id/);
  assert.doesNotMatch(cutover,/SET t\.(listing_id|price|stock|change_details)=/);
  assert.doesNotMatch(cutover,/UPDATE store_finished_products[^;]*SET t\.id=/);
  assert.doesNotMatch(cutover,/UPDATE (finished|accessory)_operation_logs[^;]*SET t\.id=/);
  for (const reason of ['t.id IS NULL','m.new_id IS NULL','m.new_id=t.product_id','order'])
    assert.throws(boundaries(reason).run,/不一致/);
});

test('recomputes only a signature for a changed service member and rejects an inconsistent original', () => {
  const f=boundaries('',true); f.run();
  const expected=createHash('sha256').update('finished:3,service:299336453006').digest('hex');
  assert.ok(f.sql.at(-1).includes("UPDATE store_bundles SET member_signature='"+expected+"' WHERE id=81"));
  assert.match(f.sql.at(-1),/SET t.record_id=m.new_id WHERE t.member_type='service'/);
  const noBundle=boundaries(); noBundle.run();
  assert.doesNotMatch(noBundle.sql.at(-1),/SET member_signature=/);
  assert.throws(boundaries('signature',true).run,/迁移前的防重复签名不符/);
});

test('slab cutover projects only slab-owned links and rejects wrong owners and types', () => {
  const statements = [];
  const reference = sql => {
    statements.push(sql);
    if (sql.includes('information_schema.columns')) return 'slab_inventory\nslab_prices';
    if (sql.startsWith('SELECT COALESCE(MAX')) return '1';
    return sql.startsWith('SELECT COUNT') ? '0' : '';
  };
  const actual = sql => sql.includes('flyway_schema_history') ? '2' : '6\t17\t299336456007\toriginal\t1';
  projectCatalogIds(reference,actual,29933645,29933646,true);
  const edits = statements.at(-1);
  for (const table of ['slab_prices','slab_off_shelf_records','slab_operation_logs'])
    assert.ok(edits.includes('UPDATE '+table+' t JOIN proof_slab_ids'));
  assert.match(edits,/WHERE t.kind='slab'/);
  assert.match(edits,/WHERE t.business_domain IN \('SLAB','SLAB_OPERATIONS_INVALIDATION'\)/);
  assert.match(edits,/markupPrices\[0\]\.slabId/);
  assert.doesNotMatch(edits,/SLAB_LOG|SET t\.(serial_no|price|stock|change_details)=|UPDATE finished_products/);
  assert.throws(()=>projectCatalogIds(q=>q.includes('m.new_id=t.slab_id')?'1':reference(q),actual,29933645,29933646,true),/重叠/);
  assert.throws(()=>mappingValues('6\t17\t299336456007\toriginal\t1'),/无效/);
  assert.throws(()=>mappingValues('1\t17\t299336451007\toriginal\t1',true),/无效/);
});
