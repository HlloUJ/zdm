// Only the reviewed V198 -> V199 transition may remove these three columns.
// Pin the artifact in the published runner, independently of the business branch.
const script = 'V199__detach_product_suppliers.sql';
export const detachmentFile = 'backend/src/main/resources/db/migration/' + script;
const approvedDigest = '823b5ee152460ef0aef4b2eb90b6d7ccfba2534423ba1dfab026408bb913d614';
const productTables = ['finished_products', 'accessory_products', 'slab_inventory'];
const hex = value => Buffer.from(value).toString('hex').toUpperCase();
const column = (table, field) => hex(table) + '\t' + hex(field);

export function verifyDetachment(migrations, digest) {
  if (migrations.length !== 1 || migrations[0] !== detachmentFile || digest !== approvedDigest) {
    throw Error('V199 迁移文件或范围与已审核版本不一致');
  }
}

function requireVersion(mysql, version, name) {
  const latest = mysql('SELECT version, script, success FROM flyway_schema_history ' +
    'WHERE version IS NOT NULL ORDER BY installed_rank DESC LIMIT 1').trim();
  if (latest !== [String(version), name, '1'].join('\t')) {
    throw Error('商品供应商解绑演练要求已成功应用指定的 V' + version);
  }
}

export function retainedColumns(mysql, original) {
  requireVersion(mysql, 198, 'V198__supply_catalog_pricing.sql');
  const removed = new Set(productTables.map(table => column(table, 'supplier_id')));
  if (!productTables.every(table => original.includes(column(table, 'id')) && original.includes(column(table, 'supplier_id')))) {
    throw Error('V199 迁移前的商品表或供应商列不完整');
  }
  return original.filter(key => !removed.has(key));
}

export function checkDetachmentResult(mysql, expected, columns, observer) {
  requireVersion(mysql, 199, script);
  const actual = columns.filter(key => !key.startsWith(hex(observer) + '\t'));
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    throw Error('V199 演练后表结构不符，仅允许移除三张商品表的 supplier_id');
  }
}
