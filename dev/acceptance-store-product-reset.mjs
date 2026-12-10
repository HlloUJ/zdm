import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const storeKeyMigration = 'backend/src/main/resources/db/migration/V186__use_store_catalog_product_keys.sql';

const emptied = new Set([
  'store_finished_products', 'store_accessory_products', 'store_finished_sale_prices', 'store_accessory_sale_prices',
  'store_finished_operation_logs', 'store_accessory_operation_logs', 'store_selection_items', 'store_selection_batches',
  'store_selection_batch_items', 'store_bundles', 'store_bundle_members',
]);
const domains = "('STORE_FINISHED_INVALIDATION','STORE_ACCESSORY_INVALIDATION','STORE_FINISHED_PRODUCT_LOG','STORE_ACCESSORY_PRODUCT_LOG')";
const removed = {
  store_finished_products: ['id'], store_accessory_products: ['id'],
  store_finished_sale_prices: ['listing_id'], store_accessory_sale_prices: ['listing_id'],
  store_finished_operation_logs: ['listing_id'], store_accessory_operation_logs: ['listing_id'],
  store_selection_batch_items: ['listing_id'], store_bundle_members: ['record_id'], catalog_spec_tasks: ['listing_id'],
};
const added = {
  store_finished_products: ['edit_version'], store_accessory_products: ['edit_version'],
  store_finished_sale_prices: ['store_id','product_id'], store_accessory_sale_prices: ['store_id','product_id'],
  product_state_activity: ['store_id'], media_references: ['product_store_scope'],
};
const identifier = name => {
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw Error('数据库核对标识无效');
  return '`' + name + '`';
};
const lines = value => value.trim() ? value.trim().split('\n') : [];
const datePattern = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const numeric = value => {
  if (!/^\d+$/.test(value)) throw Error('数据库核对数值无效');
  return value;
};

export function beginsStoreProductReset(stage, mysql, options) {
  return options?.storeProductReset === true && existsSync(join(stage, storeKeyMigration)) &&
    mysql("SELECT COUNT(*) FROM flyway_schema_history WHERE version='186'") === '0';
}

export function storeProductResetClock(mysql) {
  const time = mysql("SELECT DATE_FORMAT(CURRENT_TIMESTAMP, '%Y-%m-%d %H:%i:%s')");
  if (!datePattern.test(time)) throw Error('无法读取数据库切换时间');
  return time;
}

function columns(mysql) {
  const source = " FROM information_schema.columns c JOIN information_schema.tables t USING(table_schema,table_name) " +
    "WHERE c.table_schema=DATABASE() AND t.table_type='BASE TABLE'";
  const expectedColumns = numeric(mysql('SELECT COUNT(*)' + source));
  const metadata = lines(mysql('SELECT c.table_name,c.column_name' + source + ' ORDER BY BINARY c.table_name,c.ordinal_position'));
  if (metadata.length !== Number(expectedColumns)) throw Error('迁移核对的表或字段清单不完整');
  return metadata.reduce((result, line) => {
    const [table, field] = line.split('\t');
    identifier(table); identifier(field);
    (result[table] ??= []).push(field);
    return result;
  }, {});
}

function resultColumns(table, before) {
  for (const field of removed[table] || []) {
    if (!before.includes(field)) throw Error('迁移起点缺少字段：' + table + '.' + field);
  }
  return [...before.filter(field => !removed[table]?.includes(field)), ...(added[table] || [])].sort();
}

// Shared expression order and an explicit NULL marker preserve multiplicity, binary values and JSON, including empty strings.
function rowQuery(table, fields, proof, side, window) {
  const expected = side === 'expected';
  let where = '';
  if (table === 'flyway_schema_history') where = ' WHERE installed_rank<=' + numeric(proof.lastMigrationRank);
  if (expected && emptied.has(table)) where = ' WHERE FALSE';
  if (expected && table === 'catalog_spec_tasks') where = ' WHERE store_id IS NULL AND tenant_id IS NULL';
  if (expected && table === 'product_state_activity') where = " WHERE NOT (business_client_code='store' AND kind IN ('store-finished','store-accessory'))";
  if (expected && table === 'media_references') where = ' WHERE business_domain NOT IN ' + domains;
  const fieldSql = fields.map(field => {
    let value = identifier(field);
    if (expected && (added[table]?.includes(field) || (table === 'catalog_spec_tasks' && field === 'store_id'))) value = '0';
    if (table === 'media_assets' && field === 'unreferenced_since' && proof.releasedMedia.length) {
      const eligible = 'id IN (' + proof.releasedMedia.map(numeric).join(',') + ')';
      // For just these previously NULL timestamps, accept the actual timestamp only during this reset.
      const anchor = numeric(proof.releaseTimeAnchor ?? proof.releasedMedia[0]);
      const allowed = expected ? eligible : eligible +
        " AND unreferenced_since BETWEEN '" + window.start + "' AND '" + window.end + "'" +
        ' AND unreferenced_since=(SELECT anchor.unreferenced_since FROM media_assets anchor WHERE anchor.id=' + anchor + ')';
      value = "CASE WHEN " + allowed + " THEN 'verified release' ELSE CAST(unreferenced_since AS CHAR) END";
    }
    return "COALESCE(SHA2(CAST(" + value + " AS BINARY),256),'NULL')";
  });
  return "SELECT SHA2(CONCAT_WS(':'," + fieldSql.join(',') + '),256) AS row_digest FROM ' + identifier(table) + where;
}

// A large media library must not expand one mysql -e argument beyond the OS command-size limit.
// Include the gaps between released IDs as well, so unaffected assets are always covered.
function rowQueries(table, fields, proof, side, window) {
  if (table !== 'media_assets' || proof.releasedMedia.length <= 256) return [rowQuery(table,fields,proof,side,window)];
  const parts = [];
  let previous;
  for (let offset=0; offset<proof.releasedMedia.length; offset+=256) {
    const releasedMedia=proof.releasedMedia.slice(offset,offset+256);
    const upper=numeric(releasedMedia.at(-1));
    const releaseTimeAnchor=proof.releasedMedia[0];
    const bounds=(previous ? 'id>'+previous+' AND ' : '')+'id<='+upper;
    parts.push(rowQuery(table,fields,{...proof,releasedMedia,releaseTimeAnchor},side,window)+' WHERE '+bounds);
    previous=upper;
  }
  parts.push(rowQuery(table,fields,{...proof,releasedMedia:[]},side,window)+' WHERE id>'+previous);
  return parts;
}

// TIMESTAMP values use the client's session time zone. Hash both snapshots in UTC.
// Business DATETIME fields, including release times, stay literal.
const utcSession="SET SESSION time_zone='+00:00';\n";

function digestRows(mysql, queries) {
  const hash = createHash('sha256');
  let count = 0;
  for (const query of queries) {
    const expected = numeric(mysql('SELECT COUNT(*) FROM ('+query+') proof_count'));
    let seen=0;
    while (seen < Number(expected)) {
      const digests = lines(mysql(utcSession+query+' ORDER BY row_digest LIMIT 4096 OFFSET '+seen));
      if (digests.length !== Math.min(4096,Number(expected)-seen)) throw Error('行摘要输出被截断或行数已变化');
      for (const digest of digests) {
        if (!/^[0-9a-f]{64}$/.test(digest)) throw Error('行摘要输出不完整');
        hash.update(digest+'\n');
      }
      seen += digests.length;
    }
    count += seen;
  }
  return {count, sha256:hash.digest('hex')};
}

function releasedMediaIds(mysql) {
  const condition='a.unreferenced_since IS NULL AND '+
    'EXISTS(SELECT 1 FROM media_references r WHERE r.media_id=a.id AND r.business_domain IN '+domains+') AND '+
    "NOT EXISTS(SELECT 1 FROM media_references r WHERE r.media_id=a.id AND r.reference_kind IN ('PREVIEW','BUSINESS') AND r.business_domain NOT IN "+domains+')';
  const ids=[];
  const expected = numeric(mysql('SELECT COUNT(*) FROM media_assets a WHERE '+condition));
  while (ids.length < Number(expected)) {
    const last=ids.length ? ' AND a.id>'+ids.at(-1) : '';
    const batch=lines(mysql('SELECT a.id FROM media_assets a WHERE '+condition+last+' ORDER BY a.id LIMIT 2048')).map(numeric);
    if (batch.length!==Math.min(2048,Number(expected)-ids.length)) throw Error('释放媒体的基准清单不完整');
    ids.push(...batch);
  }
  return ids;
}

// Read with writers stopped, or on the isolated dump before the application starts.
export function prepareStoreProductResetProof(mysql) {
  if (mysql("SELECT COUNT(*) FROM flyway_schema_history WHERE version='186'") !== '0') throw Error('V186 已经执行，无法生成改造前核对数据');
  const schema = columns(mysql);
  for (const table of [...emptied, 'media_assets','media_references','product_state_activity','catalog_spec_tasks','flyway_schema_history']) {
    if (!schema[table]) throw Error('缺少门店商品改造前数据表：' + table);
  }
  const proof = {
    format:1,
    lastMigrationRank: numeric(mysql('SELECT COALESCE(MAX(installed_rank),0) FROM flyway_schema_history')),
    releasedMedia: releasedMediaIds(mysql),
    tables:{},
  };
  for (const [table, original] of Object.entries(schema)) {
    const fields = resultColumns(table, original);
    proof.tables[table] = {fields, ...digestRows(mysql,rowQueries(table,fields,proof,'expected'))};
  }
  return proof;
}

function validateWindow(proof, window) {
  if (proof.format !== 1 || !datePattern.test(window?.start) || !datePattern.test(window?.end) || window.start > window.end)
    throw Error('门店商品切换核对时间无效');
}

function verifyStoreProductSchema(mysql, proof) {
  const actual=columns(mysql);
  const names = Object.keys(proof.tables).sort();
  if (JSON.stringify(names) !== JSON.stringify(Object.keys(actual).sort())) throw Error('切换前后表清单不一致');
  for (const table of names) {
    if (JSON.stringify(proof.tables[table].fields) !== JSON.stringify(actual[table].sort()))
      throw Error('切换字段与授权不符：'+table);
  }
  const indexes = lines(mysql("SELECT table_name,index_name,non_unique,GROUP_CONCAT(column_name ORDER BY seq_in_index) FROM information_schema.statistics WHERE table_schema=DATABASE() GROUP BY table_name,index_name,non_unique"));
  const wanted = [
    'store_finished_products\tPRIMARY\t0\tstore_id,finished_product_id','store_accessory_products\tPRIMARY\t0\tstore_id,accessory_product_id',
    ...['finished','accessory'].map(kind=>'store_'+kind+'_sale_prices\tPRIMARY\t0\tstore_id,product_id,sku_id'),
    'store_bundle_members\tPRIMARY\t0\tbundle_id,member_type,product_id','product_state_activity\tPRIMARY\t0\tkind,business_client_code,store_id,record_id',
    'catalog_spec_tasks\tPRIMARY\t0\tproduct_kind,product_id,store_id,sku_id',
    'media_references\tuk_media_references_business_field\t0\tbusiness_domain,business_id,product_store_scope,field_key',
  ];
  for (const key of wanted) if (!indexes.includes(key)) throw Error('缺少目标唯一键：'+key);
  const constraints=lines(mysql("SELECT tc.table_name,tc.constraint_name,tc.enforced FROM information_schema.table_constraints tc WHERE tc.table_schema=DATABASE() AND tc.constraint_type='CHECK'"));
  for (const key of ['product_state_activity\tchk_state_store_scope','catalog_spec_tasks\tchk_spec_task_store','media_references\tchk_media_product_store']) {
    if (!constraints.includes(key+'\tYES')) throw Error('缺少有效范围约束：'+key);
  }
  const versions=mysql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN ('store_finished_products','store_accessory_products') AND column_name='edit_version' AND column_type='char(36)' AND is_nullable='NO' AND collation_name='ascii_bin' AND column_default IS NULL");
  if (versions!=='2') throw Error('门店商品编辑版本约束不符');
  const selectionTimes=mysql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name IN ('store_finished_products','store_accessory_products') AND column_name='created_at' AND data_type='datetime' AND datetime_precision=6 AND is_nullable='NO' AND LOWER(column_default)='current_timestamp(6)'");
  if (selectionTimes!=='2') throw Error('门店商品选入时间精度或默认值不符');
  const scopeFields=mysql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND data_type='bigint' AND is_nullable='NO' AND (" +
    "(table_name IN ('store_finished_sale_prices','store_accessory_sale_prices') AND column_name IN ('store_id','product_id')) OR " +
    "(table_name IN ('catalog_spec_tasks','product_state_activity') AND column_name='store_id' AND column_default='0'))");
  if (scopeFields!=='6') throw Error('门店商品或规格范围字段不符');
  const mediaScope=mysql("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='media_references' " +
    "AND column_name='product_store_scope' AND data_type='bigint' AND extra='STORED GENERATED' " +
    "AND generation_expression LIKE '%STORE_FINISHED_INVALIDATION%' AND generation_expression LIKE '%STORE_ACCESSORY_INVALIDATION%' " +
    "AND generation_expression LIKE '%business_domain%' AND generation_expression LIKE '%store_id%'");
  if (mediaScope!=='1') throw Error('媒体门店范围生成列不符');
  const fks=lines(mysql("SELECT k.table_name,k.referenced_table_name,r.delete_rule,GROUP_CONCAT(CONCAT(k.column_name,'=',k.referenced_column_name) ORDER BY k.ordinal_position) FROM information_schema.key_column_usage k JOIN information_schema.referential_constraints r USING(constraint_schema,table_name,constraint_name) WHERE k.table_schema=DATABASE() GROUP BY k.table_name,k.referenced_table_name,r.delete_rule,k.constraint_name"));
  for (const kind of ['finished','accessory']) {
    if (!fks.includes('store_'+kind+'_sale_prices\tstore_'+kind+'_products\tCASCADE\tstore_id=store_id,product_id='+kind+'_product_id'))
      throw Error('门店售价复合外键或级联条件不符');
  }
}

export function verifyStoreProductResetProof(mysql, proof, window) {
  validateWindow(proof,window);
  const lastRank = numeric(proof.lastMigrationRank);
  const nextRank = BigInt(lastRank) + 1n;
  const additions = lines(mysql('SELECT installed_rank,version,success,type,script,checksum IS NOT NULL,installed_on IS NOT NULL ' +
    'FROM flyway_schema_history WHERE installed_rank>' + lastRank + ' ORDER BY installed_rank'));
  const expectedMigration = [nextRank.toString(), '186', '1', 'SQL', storeKeyMigration.split('/').at(-1), '1', '1'].join('\t');
  if (additions.length !== 1 || additions[0] !== expectedMigration)
    throw Error('未能确认仅由预期的 V186 SQL 脚本成功完成迁移');
  verifyStoreProductSchema(mysql,proof);
  for (const [table,expected] of Object.entries(proof.tables)) {
    const queries=rowQueries(table,expected.fields,proof,'actual',window);
    const actual=digestRows(mysql,queries);
    if (actual.count!==expected.count || actual.sha256!==expected.sha256)
      throw Error('门店商品切换的数据变化与授权不符：'+table+'（预期 '+expected.count+' 行，实际 '+actual.count+' 行）');
  }
}
