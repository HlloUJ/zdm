import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { database, window } from './fixtures/store-product-reset.mjs';
import { storeKeyMigration } from '../dev/acceptance-store-product-reset.mjs';
import { detachmentFile } from '../dev/acceptance-supplier-detachment.mjs';
import { rehearseMigration } from '../dev/acceptance-migration.mjs';

const dbPath = '/var/lib/mysql';
const imagePath = '/data/zdm/craft-images';
const ledgerPath = '/data/store-exit-ledger';
const named = (source, target) => ({ type: 'volume', source, target });
const rawHex = value => Buffer.from(value).toString('hex').toUpperCase();

// Model the Compose and SQL client boundaries. Real MySQL executes the same queries in the R4 rehearsal.
function fixture(t, { detach = false, imageAfter = 'kept.jpg', rowsAfter = 1, changeConfig = () => {}, healthy = true, failStart = false, failCleanup = false, sharedImage = false, changedFile, catalog = false, storeReset = false, originalReference = "kept.jpg" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zdm-migration-contract-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const backup = join(dir, 'original.sql');
  writeFileSync(backup, 'isolated fixture');
  const operations = [];
  const phases=[];
  let source, result;
  if (storeReset) {
    source=database(t,false);
    result=database(t,true);
    if (storeReset==='changed order') result.db.exec('UPDATE orders SET amount=1');
  }
  let candidateRunning = false;
  let projected = false;
  let stage, projectName, built = false;
  const imageId = 'sha256:'+'e'.repeat(64);
  function run(cwd, program, args, options) {
    if (program === 'tar') mkdirSync(join(cwd, 'backend/src/main/resources/db/migration'), { recursive: true });
    if (program === 'tar' && detach) writeFileSync(join(cwd, detachmentFile), 'unreviewed migration');
    if (program === 'tar' && storeReset) {
      writeFileSync(join(cwd,storeKeyMigration),'fixture migration');
      mkdirSync(join(cwd,'backend/audit'),{recursive:true});
      writeFileSync(join(cwd,'backend/audit/reset-store-product-data.sql'),'fixture reset');
    }
    if (program === 'tar' && catalog) {
      mkdirSync(join(cwd,'backend/src/main/java/db/migration'),{recursive:true});
      writeFileSync(join(cwd,'backend/src/main/java/db/migration/V177__rekey_catalog_records.java'),'fixture');
      writeFileSync(join(cwd,'backend/src/main/resources/db/migration/V176__catalog_id_migration_map.sql'),'fixture');
    }
    if (program === 'git' || program === 'tar' || program === process.execPath) return '';
    if (program === 'cmp') return execFileSync(program, args, { cwd });
    assert.equal(program, 'docker');
    if (cwd === dir) {
      assert.deepEqual(args.slice(0, 3), ['compose', 'exec', '-T']);
      const data = args.includes('tar') ? 'archive' : 'original checksum';
      writeFileSync(options.stdio[1], data);
      return '';
    }
    if (args[0]==='image' && args[1]==='ls') return built?imageId:'';
    if (args[0]==='image' && args[1]==='inspect') return JSON.stringify([projectName+'-ledger:latest',...(sharedImage ? ['shared:latest'] : [])])+'\n'+projectName+'\nledger';
    if (args[0]==='ps') return '';
    if (args[0]==='image' && args[1]==='rm') { assert.equal(args[2],imageId); built=false; return ''; }
    stage = cwd;
    const identity = args[2]; projectName=identity;
    const command = args.slice(args.indexOf('preflight.yml') + 1);
    operations.push(command[0]);
    if (command[0] === 'config') {
      const config = {
        name: identity,
        networks: { default: { name: identity + '_default' } },
        volumes: Object.fromEntries(['database', 'media', 'ledger'].map(key => [key, { name: identity + '_' + key }])),
        services: {
          mysql: { volumes: [named('database', dbPath)] },
          backend: { volumes: [named('media', imagePath), { type: 'bind', source: join(stage, 'backend'), target: '/workspace/backend' }] },
          ledger: { volumes: [named('ledger', ledgerPath)] },
        },
      };
      changeConfig(config);
      return JSON.stringify(config);
    }
    if (command[0] === 'up') {
      candidateRunning ||= command.includes('backend');
      if (candidateRunning && storeReset) {
        assert.ok(phases.includes('proof'));
        phases.push('start');
        const migrations=join(stage,'backend/src/main/resources/db/migration');
        assert.ok(!readdirSync(migrations).some(name=>name.startsWith('afterMigrate__')));
      } else if (candidateRunning) {
        const callbacks = join(stage, 'backend/src/main/resources/db/migration');
        const name = readdirSync(callbacks).find(file => file.startsWith("afterMigrate__"));
        assert.match(name, /^afterMigrate__/);
        const callback = readFileSync(join(callbacks, name), 'utf8');
        assert.match(callback, /SHA2/);
        assert.match(callback, /`image`/);
      }
      if (candidateRunning && failStart) throw Error('candidate startup failed');
      return '';
    }
    if (command[0] === 'build') { built=true; return ''; }
    if (command[0] === 'run') {
      if (storeReset && !command.includes('tar')) {
        assert.ok(command.includes('--no-deps') && command.includes('backend') && !command.includes('--service-ports'));
        assert.equal(candidateRunning,false);
        const mode = command.at(-1);
        assert.equal(mode, phases.includes('reset') ? 'migrate' : 'inspect');
        assert.match(options.input,/class StoreKeyFlyway/);
        const phase = mode === 'inspect' ? 'preflight' : 'migrate';
        phases.push(phase);
        if (storeReset==='failed '+phase) throw Error('runner unavailable');
        const receipt = 'ZDM-V186-FLYWAY-' + mode;
        assert.ok(options.input.includes('System.out.println("' + receipt + '");'));
        return storeReset==='missing '+phase+' receipt' ? '' : receipt;
      }
      assert(command.includes('tar'));
      assert.equal(readFileSync(options.stdio[0], 'utf8'), 'archive');
      return '';
    }
    if (command[0] === 'down') {
      if (failCleanup) throw Error('project still in use');
      return '';
    }
    assert.equal(command[0], 'exec');
    if (command.includes('cd "$1"; exec sha256sum -c -')) {
      assert.equal(readFileSync(options.stdio[0], 'utf8'), 'original checksum');
      if (command[2] === changedFile) throw Error('checksum mismatch');
      return '';
    }
    if (command.includes('backend')) return JSON.stringify({ status: healthy ? 'UP' : 'DOWN' });
    assert(command.includes('mysql'));
    const query = command.includes('-e') ? command.at(-1) : readFileSync(options.stdio[0], 'utf8');
    if (query === 'isolated fixture') return '';
    if (storeReset) {
      assert.equal(candidateRunning,false);
      if (query.startsWith('SET @reset_store_product_database')) {
        assert.ok(query.endsWith('fixture reset'));
        phases.push('reset');
        return '';
      }
      if (query.includes('DATE_FORMAT(CURRENT_TIMESTAMP')) return phases.includes('reset') ? window.end : window.start;
      if (phases.includes('migrate') && !phases.includes('proof')) phases.push('proof');
      return (phases.includes('migrate') ? result : source).mysql(query);
    }
    if (catalog) {
      if (query.startsWith('SELECT COUNT(*) FROM flyway_schema_history')) return candidateRunning?'2':'0';
      if (query.startsWith('SELECT COUNT(*) FROM information_schema.tables')) return '0';
      if (query.startsWith('SELECT type_code,old_id')) return '1\t12\t299336451001\toriginal\t1';
      if (query.startsWith('SELECT table_name FROM information_schema.columns')) return '';
      if (query.startsWith('CREATE ') || query.startsWith('INSERT INTO proof_catalog_ids')) return '';
      if (query.startsWith('SET SESSION foreign_key_checks=0')) { projected=true; return ''; }
      if (query.startsWith('SELECT COALESCE(MAX(') || query.startsWith('SELECT COUNT(*)')) return '0';
    }
    if (/information_schema\.columns/i.test(query)) return rawHex('accounts') + '\t' + rawHex('image');
    if (/information_schema\.tables/i.test(query)) return 'accounts';
    if (command.includes('-e') && /COUNT\(\*\)/i.test(query)) return '1';
    const reference = command.some(value=>typeof value==='string' && value.endsWith('_expected'));
    assert.match(query, candidateRunning && !reference ? /LOWER\(HEX\(row_digest\)\)/ : /SHA2/i);
    assert.match(query, /`accounts`/);
    assert.match(query, /COUNT\(\*\)/);
    if (!candidateRunning) assert.match(query, /`image`/);
    const value = reference ? (projected?'approved numbering':originalReference) : (candidateRunning ? imageAfter : 'kept.jpg');
    writeFileSync(options.stdio[1], 'rows:' + (candidateRunning ? rowsAfter : 1) + '\n' +
      createHash('sha256').update(value).digest('hex') + '\n');
    return '';
  }
  const rehearse = () => rehearseMigration(dir, 'candidate', backup, { services: { backend: { volumes: [] } } }, run, {
    storeProductReset: Boolean(storeReset), migrations: detach ? [detachmentFile] : [],
  });
  const checkCleanup = () => {
    assert.equal(operations.at(-1), 'down');
    assert.equal(existsSync(stage), false);
    assert.equal(readFileSync(backup, 'utf8'), 'isolated fixture');
  };
  return { rehearse, operations, phases, checkCleanup, get stage() { return stage; }, backup };
}

test('a file named V199 cannot authorize a different migration or reach the candidate backend', t => {
  const f = fixture(t, { detach: true });
  assert.throws(f.rehearse, /V199 迁移文件/);
  assert(!f.operations.includes('build'));
  f.checkCleanup();
});

test('migration rehearsal accepts intact original values and rejects changes with equal row counts', t => {
  const intact = fixture(t);
  intact.rehearse();
  intact.checkCleanup();
  const changed = fixture(t, { imageAfter: 'other.jpg' });
  assert.throws(changed.rehearse, /已有数据/);
  changed.checkCleanup();
  const missingAfterStartup = fixture(t, { rowsAfter: 0 });
  assert.throws(missingAfterStartup.rehearse, /已有数据/);
  missingAfterStartup.checkCleanup();
  const unhealthy = fixture(t, { healthy: false });
  assert.throws(unhealthy.rehearse, /健康/);
  unhealthy.checkCleanup();
});

test('migration rehearsal refuses unowned mounts and published service ports before starting any service', t => {
  for (const changeConfig of [
    c => { c.services.mysql.volumes[0] = { type: 'bind', source: '/unrelated', target: dbPath }; },
    c => { c.services.backend.volumes[0] = named('ledger', imagePath); },
    c => { c.services.ledger.volumes[0] = named('media', ledgerPath); },
    c => { c.services.ledger.ports = [{ published: 8090, target: 8090 }]; },
    c => { c.volumes.media.external = true; },
    c => { c.volumes.media.name = c.volumes.ledger.name; },
    c => { c.volumes.media.labels = { 'com.zdm.retained-data': 'media' }; },
  ]) {
    const f = fixture(t, { changeConfig });
    assert.throws(f.rehearse, /独立/);
    assert.deepEqual(f.operations, ['config']);
  }
});

test('an interrupted migration preserves its source and retains the recovery directory if teardown fails', t => {
  const interrupted = fixture(t, { failStart: true });
  assert.throws(interrupted.rehearse, /candidate startup failed/);
  interrupted.checkCleanup();
  const occupied = fixture(t, { failStart: true, failCleanup: true });
  assert.throws(occupied.rehearse, error => error.message.includes(occupied.stage) && error.cause?.message === 'project still in use');
  assert.equal(existsSync(occupied.stage), true);
  assert.equal(readFileSync(occupied.backup, 'utf8'), 'isolated fixture');
});

test('changing an original media or ledger file refuses the candidate even when all rows match', t => {
  for (const service of ['backend', 'ledger']) {
    const f = fixture(t, { changedFile: service });
    assert.throws(f.rehearse, error => error.message.includes('原文件') && error.message.includes(service));
    f.checkCleanup();
  }
});

test('the independently restored backup permits only the expected rekey and catches wrong data at equal counts', t => {
  const good = fixture(t,{catalog:true,imageAfter:'approved numbering'});
  good.rehearse(); good.checkCleanup();
  for (const changed of ['wrong SKU owner','different price','kept.jpg']) {
    const wrong = fixture(t,{catalog:true,imageAfter:changed});
    assert.throws(wrong.rehearse,/未获准的字段变化或关联错误/);
    wrong.checkCleanup();
  }
  const baseline = fixture(t,{catalog:true,imageAfter:'approved numbering',originalReference:'wrong backup'});
  assert.throws(baseline.rehearse);
  baseline.checkCleanup();
});

test('a second tag protects a rehearsal image and its recovery record', t => {
  const f = fixture(t, { sharedImage: true });
  assert.throws(f.rehearse, error => error.cause?.message.includes('引用已变化'));
  assert.ok(existsSync(f.stage));
});

test('store reset uses Flyway alone, verifies the database, then starts the isolated application', t => {
  const good=fixture(t,{storeReset:true});
  good.rehearse();
  assert.deepEqual(good.phases,['preflight','reset','migrate','proof','start']);
  good.checkCleanup();

  const changed=fixture(t,{storeReset:'changed order'});
  assert.throws(changed.rehearse,/orders/);
  assert.deepEqual(changed.phases,['preflight','reset','migrate','proof']);
  changed.checkCleanup();

  const broken=fixture(t,{storeReset:'failed preflight'});
  assert.throws(broken.rehearse,/Flyway.*V186 检查失败/);
  assert.deepEqual(broken.phases,['preflight']);
  broken.checkCleanup();

  const migration=fixture(t,{storeReset:'failed migrate'});
  assert.throws(migration.rehearse,/Flyway.*V186 迁移失败/);
  assert.deepEqual(migration.phases,['preflight','reset','migrate']);
  migration.checkCleanup();

  for (const phase of ['preflight','migrate']) {
    const missing=fixture(t,{storeReset:'missing '+phase+' receipt'});
    assert.throws(missing.rehearse,/Flyway.*失败/);
    assert.deepEqual(missing.phases,phase==='preflight' ? ['preflight'] : ['preflight','reset','migrate']);
    missing.checkCleanup();
  }
});
