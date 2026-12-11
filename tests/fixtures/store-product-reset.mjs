import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { storeKeyMigration } from '../../dev/acceptance-store-product-reset.mjs';

export const window = {start:'2026-12-10 10:00:00', end:'2026-12-10 10:00:02'};
const indexes = [
  ...['finished','accessory'].flatMap(k => [
    'store_'+k+'_products\tPRIMARY\t0\tstore_id,'+k+'_product_id',
    'store_'+k+'_sale_prices\tPRIMARY\t0\tstore_id,product_id,sku_id',
  ]),
  'store_bundle_members\tPRIMARY\t0\tbundle_id,member_type,product_id',
  'product_state_activity\tPRIMARY\t0\tkind,business_client_code,store_id,record_id',
  'catalog_spec_tasks\tPRIMARY\t0\tproduct_kind,product_id,store_id,sku_id',
  'media_references\tuk_media_references_business_field\t0\tbusiness_domain,business_id,product_store_scope,field_key',
];

export function database(t, migrated) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.function('SHA2',(value,bits) => value === null ? null : createHash('sha256').update(value).digest('hex'));
  db.function('CONCAT_WS',{varargs:true},(sep,...args) => args.join(sep));
  const schema = {
    orders:['id','amount'], store_categories:['id','name'],
    flyway_schema_history:['installed_rank','version','success','type','script','checksum','installed_on'],
    media_assets:['id','unreferenced_since','updated_at'],
    media_references:['id','media_id','business_domain','reference_kind',...(migrated?['product_store_scope']:[])],
    store_bundles:['id','member_signature'], store_bundle_members:['bundle_id','member_type','product_id',...(migrated?[]:['record_id'])],
    store_selection_items:['id'], store_selection_batches:['id'], store_selection_batch_items:['id',...(migrated?[]:['listing_id'])],
    catalog_spec_tasks:['product_id','store_id','tenant_id','sku_id',...(migrated?[]:['listing_id'])],
    product_state_activity:['kind','business_client_code','record_id',...(migrated?['store_id']:[])],
  };
  for (const k of ['finished','accessory']) {
    schema['store_'+k+'_products']=['store_id',k+'_product_id',migrated?'edit_version':'id'];
    schema['store_'+k+'_sale_prices']=['sku_id',...(migrated?['store_id','product_id']:['listing_id'])];
    schema['store_'+k+'_operation_logs']=['id',...(migrated?[]:['listing_id'])];
  }
  for(const [table,fields] of Object.entries(schema))
    db.exec('CREATE TABLE '+table+' ('+fields.map(field => field + (/^(id|.*_id|installed_rank|success|product_store_scope|amount)$/.test(field) ? ' INTEGER' : ' TEXT')).join(',')+')');
  function insert(table,...values) {
    db.prepare('INSERT INTO '+table+' VALUES('+values.map(()=>'?').join(',')+')').run(...values);
  }
  insert('orders',17,200); insert('store_categories',24,'浴室柜');
  insert('flyway_schema_history',88,'185',1,'SQL','V185__original.sql',123,'2026-12-09 10:00:00');
  if(migrated) insert('flyway_schema_history',89,'186',1,'SQL',storeKeyMigration.split('/').at(-1),456,window.start);
  for (const id of [1,2,3,4]) insert('media_assets',id,(id===1 && migrated)?window.start:(id===4?'2025-01-01 00:00:00':null),'original');
  // #1 loses its last live ref. #2 retains a shared BUSINESS ref. #3 has never belonged to this reset.
  for(const [id,media,domain,kind] of [[1,1,'STORE_FINISHED_INVALIDATION','HISTORY'],[2,2,'STORE_ACCESSORY_PRODUCT_LOG','HISTORY'],[3,2,'FINISHED_PRODUCT','BUSINESS'],[4,4,'STORE_FINISHED_INVALIDATION','HISTORY']]) {
    if(!migrated || id===3) insert('media_references',id,media,domain,kind,...(migrated?[0]:[]));
  }
  if(migrated) {
    insert('catalog_spec_tasks',43,0,null,7);
    insert('product_state_activity','finished','admin',43,0);
  } else {
    insert('catalog_spec_tasks',43,null,null,7,0); insert('catalog_spec_tasks',43,2,1,7,89);
    insert('product_state_activity','finished','admin',43); insert('product_state_activity','store-finished','store',89);
    for(const name of ['store_finished_products','store_accessory_products']) insert(name,2,43,89);
    for(const name of ['store_finished_sale_prices','store_accessory_sale_prices']) insert(name,7,89);
    for(const name of ['store_finished_operation_logs','store_accessory_operation_logs','store_selection_batch_items']) insert(name,1,89);
    insert('store_bundle_members',1,'finished',43,89); insert('store_bundles',1,'original');
    insert('store_selection_items',1); insert('store_selection_batches',1);
  }
  const mysql = sql => {
    if (sql.startsWith('SET SESSION time_zone=')) sql = sql.slice(sql.indexOf(';') + 1).trimStart();
    if(sql.startsWith('SELECT COUNT(*) FROM information_schema.columns c JOIN')) return String(Object.values(schema).reduce((n,columns)=>n+columns.length,0));
    if(sql.includes('information_schema.columns c JOIN')) return Object.entries(schema).flatMap(([t,fields])=>fields.map(f=>t+'\t'+f)).join('\n');
    if(sql.includes('information_schema.statistics')) return indexes.join('\n');
    if(sql.includes('information_schema.table_constraints')) return ['product_state_activity\tchk_state_store_scope','catalog_spec_tasks\tchk_spec_task_store','media_references\tchk_media_product_store'].map(k=>k+'\tYES').join('\n');
    if(sql.includes('information_schema.columns') && sql.includes("column_name='edit_version'")) return '2';
    if(sql.includes('datetime_precision=6')) return '2';
    if(sql.includes("column_default='0'")) return '6';
    if(sql.includes('information_schema.columns') && sql.includes("column_name='product_store_scope'")) return '1';
    if(sql.includes('information_schema.referential_constraints')) return ['finished','accessory'].map(k=>'store_'+k+'_sale_prices\tstore_'+k+'_products\tCASCADE\tstore_id=store_id,product_id='+k+'_product_id').join('\n');
    const sqliteSql=sql.replaceAll(' AS BINARY)',' AS BLOB)').replaceAll(' AS CHAR)',' AS TEXT)');
    return db.prepare(sqliteSql).all().map(row=>Object.values(row).join('\t')).join('\n');
  };
  return {db,mysql};
}
