import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkDetachmentResult, detachmentFile, retainedColumns, verifyDetachment,
} from '../dev/acceptance-supplier-detachment.mjs';

const digest = '823b5ee152460ef0aef4b2eb90b6d7ccfba2534423ba1dfab026408bb913d614';
const before = () => '198\tV198__supply_catalog_pricing.sql\t1\n';
const after = () => '199\tV199__detach_product_suppliers.sql\t1\n';
const key = (table, column) => [table, column].map(part => Buffer.from(part).toString('hex').toUpperCase()).join('\t');
const products = ['finished_products', 'accessory_products', 'slab_inventory'];
const originals = [
  ...products.flatMap(table => ['id', 'supplier_id', 'name', 'stock'].map(field => key(table, field))),
  key('suppliers', 'id'), key('supplier_supply_type_links', 'supplier_id'), key('finished_operation_logs', 'change_details'),
];
const observer = 'test_observer';
const expected = originals.filter(field => !products.some(table => key(table, 'supplier_id') === field));

test('only the reviewed V199 artifact can run alone', () => {
  verifyDetachment([detachmentFile], digest);
  assert.throws(() => verifyDetachment([detachmentFile], '0'.repeat(64)), /V199/);
  assert.throws(() => verifyDetachment(['other.sql'], digest), /V199/);
  assert.throws(() => verifyDetachment([detachmentFile, 'V200.sql'], digest), /V199/);
});

test('V199 requires the complete V198 schema and a successful version transition', () => {
  for (const invalid of ['', before().replace('198', '197'), before().replace('supply', 'other'), before().replace('\t1', '\t0')]) {
    assert.throws(() => retainedColumns(() => invalid, originals), /V198/);
  }
  for (const table of products) {
    for (const col of ['id', 'supplier_id']) {
      assert.throws(() => retainedColumns(before, originals.filter(key_ => key_ !== key(table, col))), /不完整/);
    }
  }
  for (const invalid of [before(), after().replace('detach', 'other'), after().replace('\t1', '\t0')]) {
    assert.throws(() => checkDetachmentResult(() => invalid, expected, expected, observer), /V199/);
  }
});

test('all other columns, including type links and logs, remain subject to the original row comparison', () => {
  const retained = retainedColumns(before, originals);
  assert.deepEqual(retained, expected);
  checkDetachmentResult(after, retained, [...expected, key(observer, 'row_digest')], observer);
  for (const table of products) {
    assert.throws(() => checkDetachmentResult(after, retained, [...expected, key(table, 'supplier_id')], observer), /表结构/);
  }
  for (const missing of expected) {
    assert.throws(() => checkDetachmentResult(after, retained, expected.filter(key_ => key_ !== missing), observer), /表结构/);
  }
  assert.throws(() => checkDetachmentResult(after, retained, [...expected, key('another', 'row_digest')], observer), /表结构/);
  assert.throws(() => checkDetachmentResult(after, retained, [...expected.slice(1), key('new', 'id')], observer), /表结构/);
});
