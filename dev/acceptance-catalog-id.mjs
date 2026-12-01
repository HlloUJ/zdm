import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const catalogMigration = 'backend/src/main/java/db/migration/V177__rekey_catalog_records.java';
const definitions = 'backend/src/main/resources/db/migration/V176__catalog_id_migration_map.sql';
const primary = ['finished_products', 'accessory_products', 'store_services', 'finished_product_variants', 'accessory_product_variants'];
export const slabMigration = 'backend/src/main/java/db/migration/V179__rekey_slabs.java';
const slabDefinitions = 'backend/src/main/resources/db/migration/V178__slab_id_migration_map.sql';

// Activate only for the first transition from the pre-cutover schema with the two approved migrations.
export function beginsCatalogCutover(stage, mysql) {
  if (!existsSync(join(stage, catalogMigration)) || !existsSync(join(stage, definitions))) return false;
  return mysql("SELECT COUNT(*) FROM flyway_schema_history WHERE version IN ('176','177')") === '0'
    && mysql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='catalog_id_migration'") === '0';
}

// Activate only for the first transition from the pre-cutover schema with the two approved migrations.
export function beginsSlabCutover(stage, mysql) {
  if (!existsSync(join(stage, slabMigration)) || !existsSync(join(stage, slabDefinitions))) return false;
  return mysql("SELECT COUNT(*) FROM flyway_schema_history WHERE version IN ('178','179')") === '0'
    && mysql("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='slab_id_migration'") === '0';
}

function requireZero(query, sql, description) {
  if (query(sql) !== '0') throw Error('商品换号演练不一致：' + description);
}

export function mappingValues(text, slabOnly = false) {
  if (!text) return [];
  return text.split('\n').map(line => {
    const [type, oldId, newId, source, applied, ...extra] = line.split('\t');
    if (extra.length || !(slabOnly ? /^6$/ : /^[1-5]$/).test(type) || !/^[0-9]{1,19}$/.test(oldId)
        || !/^[1-9][0-9]{3,18}$/.test(newId) || newId.at(-4) !== type
        || !['original','migration'].includes(source) || applied !== '1')
      throw Error('商品换号映射包含无效类型、编号或完成状态');
    return '(' + [type,oldId,newId,"'" + source + "'"].join(',') + ')';
  });
}

// Reproduce only the permitted substitutions on a separately restored copy. The strict row
// digest is then reused for every original column, including immutable JSON, log IDs and dates.
export function projectCatalogIds(reference, actual, startMinute, endMinute, slabOnly = false) {
  const mapping = slabOnly ? 'proof_slab_ids' : 'proof_catalog_ids';
  const versions = slabOnly ? "'178','179'" : "'176','177'";
  if (!Number.isSafeInteger(startMinute) || !Number.isSafeInteger(endMinute) || endMinute < startMinute)
    throw Error('无法核实商品换号演练的时间窗口');
  if (actual("SELECT COUNT(*) FROM flyway_schema_history WHERE version IN (" + versions + ") AND success") !== '2')
    throw Error('商品换号迁移尚未成功');
  const data = mappingValues(actual(slabOnly
    ? 'SELECT 6,old_id,new_id,minute_source,applied FROM slab_id_migration ORDER BY old_id'
    : 'SELECT type_code,old_id,new_id,minute_source,applied FROM catalog_id_migration ORDER BY type_code,old_id'), slabOnly);
  reference('CREATE TABLE ' + mapping + ' (k TINYINT NOT NULL,old_id BIGINT NOT NULL,new_id BIGINT NOT NULL,'
    + 'minute_source VARCHAR(16) NOT NULL,PRIMARY KEY(k,old_id),UNIQUE KEY(new_id))');
  for (let index = 0; index < data.length; index += 400) {
    reference('INSERT INTO ' + mapping + ' VALUES ' + data.slice(index,index + 400).join(','));
  }
  const sources = slabOnly ? [[6, 'slab_inventory']] : primary.map((table, i) => [i + 1, table]);
  for (const [type, table] of sources) {
    requireZero(reference, 'SELECT COUNT(*) FROM ' + table + ' t LEFT JOIN ' + mapping
      + ' m ON m.k=' + type + ' AND m.old_id=t.id WHERE m.new_id IS NULL', table + ' 缺少旧号');
    requireZero(reference, 'SELECT COUNT(*) FROM ' + mapping + ' m LEFT JOIN ' + table
      + ' t ON t.id=m.old_id WHERE m.k=' + type + ' AND t.id IS NULL', table + ' 存在多余映射');
    const minute = 'FLOOR(UNIX_TIMESTAMP(t.created_at)/60)';
    requireZero(reference, 'SELECT COUNT(*) FROM ' + table + ' t JOIN ' + mapping
      + ' m ON m.k=' + type + ' AND m.old_id=t.id WHERE '
      + "(m.minute_source='original' AND NOT (" + minute + ' <=> m.new_id DIV 10000)) OR '
      + "(m.minute_source='migration' AND (m.new_id DIV 10000 NOT BETWEEN " + startMinute + ' AND ' + endMinute
      + ' OR (' + minute + '>0 AND (SELECT COUNT(*) FROM ' + table + ' x WHERE FLOOR(UNIX_TIMESTAMP(x.created_at)/60)=' + minute + ')<=1000)))',
      table + ' 的编号分钟与原记录或迁移窗口不符');
  }
  const timestamps = new Set(reference("SELECT table_name FROM information_schema.columns WHERE table_schema=DATABASE() AND column_name='updated_at'").split('\n'));
  const statements = ['SET SESSION foreign_key_checks=0','START TRANSACTION'];
  const holdTime = table => timestamps.has(table) ? ',t.updated_at=t.updated_at' : '';
  function column(table, field, type, scope = 'TRUE') {
    requireZero(reference, 'SELECT COUNT(*) FROM ' + table + ' t JOIN ' + mapping + ' m ON m.k=' + type
      + ' AND m.new_id=t.' + field + ' WHERE ' + scope, table + '.' + field + ' 的新号与原有关联重叠');
    statements.push('UPDATE ' + table + ' t JOIN ' + mapping + ' m ON m.k=' + type + ' AND m.old_id=t.' + field
      + ' SET t.' + field + '=m.new_id' + holdTime(table) + ' WHERE ' + scope);
  }
  function jsonField(table, field, path, type) {
    const node = "JSON_EXTRACT(t." + field + ",'" + path + "')";
    // Keep JSON strings distinct from JSON numbers. Let MySQL preserve every other JSON value at its original precision.
    for (const [jsonType,value] of [['INTEGER','m.new_id'],['STRING','CAST(m.new_id AS CHAR)']]) {
      statements.push('UPDATE ' + table + ' t JOIN ' + mapping + ' m ON m.k=' + type
        + ' AND CAST(JSON_UNQUOTE(' + node + ') AS DECIMAL(20,0))=m.old_id'
        + " SET t." + field + "=JSON_SET(t." + field + ",'" + path + "'," + value + ')' + holdTime(table)
        + " WHERE JSON_TYPE(" + node + ")='" + jsonType + "' AND JSON_UNQUOTE(" + node + ") REGEXP '^[0-9]+$'");
    }
  }
  function jsonArray(table, field, array, fields) {
    const length = Number(reference("SELECT COALESCE(MAX(JSON_LENGTH(" + field + ",'$." + array + "')),0) FROM " + table));
    if (!Number.isSafeInteger(length) || length < 0) throw Error('无法核实规格快照长度');
    for (let i = 0; i < length; i++) for (const [name,type] of fields) {
      jsonField(table,field,'$.' + array + '[' + i + '].' + name,type);
    }
  }
  if (slabOnly) {
    const table = 'slab_inventory', snapshot = 'operations_invalidated_snapshot';
    for (const child of ['slab_prices', 'slab_off_shelf_records', 'slab_operation_logs']) column(child, 'slab_id', 6);
    column('product_state_activity', 'record_id', 6, "t.kind='slab'");
    column('media_references', 'business_id', 6, "t.business_domain IN ('SLAB','SLAB_OPERATIONS_INVALIDATION')");
    jsonField(table, snapshot, '$.id', 6);
    for (const array of ['markupPrices','offShelfRecords','sourceOffShelfRecords'])
      jsonArray(table, snapshot, array, [['slabId', 6]]);
    column(table, 'id', 6);
    statements.push('COMMIT','SET SESSION foreign_key_checks=1');
    reference(statements.join(';\n'));
    return;
  }
  for (const [i,kind] of ['finished','accessory'].entries()) {
    const type = i + 1, sku = type + 3;
    const product = kind + '_products', listing = 'store_' + product;
    const key = kind + '_product_id', property = kind + 'ProductId';
    for (const suffix of ['attribute_entries','variants','guide_prices','prices'])
      column(kind + '_product_' + suffix,key,type);
    for (const table of [listing,'store_' + kind + '_operation_logs']) column(table,key,type);
    for (const table of [kind + '_product_guide_prices',kind + '_product_prices','store_' + kind + '_sale_prices']) column(table,'sku_id',sku);
    column(kind + '_operation_logs','product_id',type);
    column('product_state_activity','record_id',type,"t.kind='" + kind + "'");
    for (const table of ['store_selection_items','store_selection_batch_items']) column(table,'product_id',type,"t.product_type='" + kind + "'");
    column('media_references','business_id',type,"t.business_domain IN ('" + kind.toUpperCase() + "_PRODUCT','" + kind.toUpperCase() + "_OPERATIONS_INVALIDATION')");
    const ops = 'operations_invalidated_snapshot', store = 'invalidated_snapshot';
    jsonField(product,ops,'$.id',type);
    jsonField(listing,store,'$.productId',type);
    for (const [table,field] of [[product,ops],[listing,store]]) jsonArray(table,field,'attributes',[[property,type]]);
    jsonArray(product,ops,'variants',[[property,type],['id',sku]]);
    for (const field of ['markupPrices','guidePrices']) jsonArray(product,ops,field,[[property,type],['skuId',sku]]);
    jsonArray(listing,store,'skus',[['skuId',sku]]);
    const variants = kind + '_product_variants';
    requireZero(actual,'SELECT COUNT(*) FROM (SELECT v.sku_order, ROW_NUMBER() OVER (PARTITION BY v.' + key + ' ORDER BY m.old_id) AS original_order'
      + ' FROM ' + variants + ' v JOIN catalog_id_migration m ON m.type_code=' + sku + ' AND m.new_id=v.id) s WHERE s.sku_order<>s.original_order',variants + ' 原规格顺序');
  }
  column('media_references','business_id',3,"t.business_domain='STORE_SERVICE_IMAGE'");
  if (reference("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='store_bundle_members'") === '1') {
    const affected = reference("SELECT DISTINCT b.bundle_id FROM store_bundle_members b JOIN " + mapping
      + " m ON m.k=3 AND m.old_id=b.record_id WHERE b.member_type='service' ORDER BY b.bundle_id");
    for (const id of affected.split('\n').filter(Boolean)) {
      if (!/^[0-9]+$/.test(id)) throw Error('套装编号无效');
      const keys = reference("SELECT b.member_type,b.record_id,COALESCE(m.new_id,b.record_id) FROM store_bundle_members b LEFT JOIN "
        + mapping + " m ON b.member_type='service' AND m.k=3 AND m.old_id=b.record_id WHERE b.bundle_id=" + id).split('\n');
      const signature = index => createHash('sha256').update(keys.map(row => {
        const parts = row.split('\t');
        if (parts.length!==3 || !['finished','accessory','service'].includes(parts[0]) || !parts.slice(1).every(n=>/^[0-9]+$/.test(n)))
          throw Error('套装成员编号无效');
        return parts[0] + ':' + parts[index];
      }).sort().join(',')).digest('hex');
      if (reference('SELECT member_signature FROM store_bundles WHERE id='+id)!==signature(1))
        throw Error('套装迁移前的防重复签名不符');
      statements.push("UPDATE store_bundles SET member_signature='" + signature(2) + "' WHERE id=" + id);
    }
    for (const [i,kind] of ['finished','accessory','service'].entries())
      column('store_bundle_members','product_id',i+1,"t.member_type='"+kind+"'");
    column('store_bundle_members','record_id',3,"t.member_type='service'");
  }
  primary.forEach((table,index) => column(table,'id',index + 1));
  statements.push('COMMIT','SET SESSION foreign_key_checks=1');
  reference(statements.join(';\n'));
}
