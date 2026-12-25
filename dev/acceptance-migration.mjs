import { createHash, randomBytes } from 'node:crypto';
import { closeSync, lstatSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beginsCatalogCutover, beginsSlabCutover, projectCatalogIds } from './acceptance-catalog-id.mjs';
import { detachmentFile, verifyDetachment, retainedColumns, checkDetachmentResult } from './acceptance-supplier-detachment.mjs';
import { runStoreProductFlyway } from './acceptance-store-product-runtime.mjs';
import {
  beginsStoreProductReset, prepareStoreProductResetProof, storeProductResetClock,
  verifyStoreProductResetProof,
} from './acceptance-store-product-reset.mjs';

function checkIsolation(config, identity, stage, historicalMigrations) {
  const privateResource = value => !value.external && value.name?.startsWith(identity + '_');
  const ownVolumes = Object.entries(config.volumes).every(([key, volume]) =>
    privateResource(volume) && volume.name === identity + '_' + key && !volume.driver_opts &&
    !Object.hasOwn(volume.labels ?? {}, 'com.zdm.retained-data'));
  if (config.name !== identity || !ownVolumes || !Object.values(config.networks).every(privateResource)) {
    throw new Error('迁移演练未能确认独立的项目、卷和网络。');
  }
  for (const [service, source, destination] of [
    ['mysql', 'database', '/var/lib/mysql'],
    ['backend', 'media', '/data/zdm/craft-images'],
    ['ledger', 'ledger', '/data/store-exit-ledger'],
  ]) {
    const { volumes, ports } = config.services[service];
    const data = volumes.find(m => m.target === destination);
    const isolated = volumes.every(m => {
      if (m.type === 'volume') return Object.hasOwn(config.volumes, m.source);
      if (m.type !== 'bind' || service !== 'backend') return false;
      return (m.target === '/workspace/backend' && m.source === join(stage, 'backend')) ||
        (m.read_only && historicalMigrations.some(original => original.source === m.source && original.target === m.target));
    });
    if (!isolated || data?.type !== 'volume' || data.source !== source || ports?.length) {
      throw new Error('迁移演练未能确认服务使用独立挂载和端口：' + service);
    }
  }
}

function schemaColumns(mysql) {
  return mysql(
    'SELECT HEX(c.TABLE_NAME), HEX(c.COLUMN_NAME) FROM information_schema.COLUMNS c ' +
    'JOIN information_schema.TABLES t USING (TABLE_SCHEMA, TABLE_NAME) ' +
    "WHERE c.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE' AND c.TABLE_NAME <> 'flyway_schema_history' " +
    'ORDER BY BINARY c.TABLE_NAME, c.ORDINAL_POSITION').split('\n').filter(Boolean);
}

// Ordered, fixed-width row digests preserve duplicate rows and distinguish NULL from an empty value.
function snapshotQueries(metadata, observer) {
  const tables = new Map();
  const identifier = hex => '`' + Buffer.from(hex, 'hex').toString('utf8').replaceAll('`', '``') + '`';
  for (const line of metadata) {
    const [table, column] = line.split('\t');
    if (!tables.has(table)) tables.set(table, []);
    tables.get(table).push("COALESCE(SHA2(CAST(" + identifier(column) + " AS BINARY), 256), 'NULL')");
  }
  const transaction = ['SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ', 'START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY'];
  const before = [...transaction, "SELECT 'observed'"];
  const after = [...transaction, "SELECT 'observed' FROM " + observer + ' WHERE table_no = 0'];
  const callback = ['CREATE TABLE ' + observer + ' (table_no INT NOT NULL, row_digest BINARY(32), INDEX(table_no, row_digest))',
    'INSERT INTO ' + observer + ' VALUES (0, NULL)'];
  let number = 0;
  for (const [table, columns] of tables) {
    number++;
    const name = identifier(table);
    const digest = "SHA2(CONCAT_WS(':', " + columns.join(', ') + '), 256)';
    const marker = "SELECT 'table:" + table + "'";
    const count = "SELECT CONCAT('rows:', COUNT(*)) FROM " + name;
    before.push(marker, count, 'SELECT ' + digest + ' AS row_digest FROM ' + name + ' ORDER BY row_digest');
    // Flyway takes this observation before application schedulers can legitimately update the restored data.
    callback.push('INSERT INTO ' + observer + ' SELECT ' + number + ', UNHEX(' + digest + ') FROM ' + name);
    after.push(marker, count, 'SELECT LOWER(HEX(row_digest)) FROM ' + observer + ' WHERE table_no = ' + number + ' ORDER BY row_digest');
  }
  const sql = statements => statements.join(';\n') + ';\n';
  return { before: sql([...before, 'COMMIT']), callback: sql(callback), after: sql([...after, 'COMMIT']) };
}

function withFile(path, flags, action) {
  const fd = openSync(path, flags, 0o600);
  try {
    return action(fd);
  } finally {
    closeSync(fd);
  }
}

function captureRows(stage, mysql, sql, name) {
  const path = join(stage, 'snapshot.sql');
  writeFileSync(path, sql, { mode: 0o600 });
  withFile(path, 'r', query =>
    withFile(join(stage, name), 'wx', result => mysql(null, { stdio: [query, result, 'pipe'] })));
}

const fileStores = [['backend', '/data/zdm/craft-images'], ['ledger', '/data/store-exit-ledger']];
const inStore = (path, command) => ['sh', '-ec', 'cd "$1"; ' + command, 'snapshot', path];

function copyFiles(directory, stage, run, project) {
  for (const [service, path] of fileStores) {
    const source = (args, fd) => run(directory, 'docker', ['compose', 'exec', '-T', service, ...args],
      { stdio: ['ignore', fd, 'pipe'] });
    withFile(join(stage, service + '.sha256'), 'wx', fd =>
      source(inStore(path, 'exec find . -type f -exec sha256sum {} +'), fd));
    const archive = join(stage, service + '.tar');
    withFile(archive, 'wx', fd => source(['tar', '-C', path, '-cf', '-', '.'], fd));
    withFile(archive, 'r', fd =>
      project(['run', '--rm', '--no-deps', '-T', '--entrypoint', 'tar', service, '-C', path, '-xf', '-'],
        { stdio: [fd, 'ignore', 'pipe'] }));
  }
}

function verifyFiles(stage, project) {
  for (const [service, path] of fileStores) {
    const manifest = join(stage, service + '.sha256');
    if (!statSync(manifest).size) continue;
    try {
      withFile(manifest, 'r', fd => project(['exec', '-T', service, ...inStore(path, 'exec sha256sum -c -')],
        { stdio: [fd, 'ignore', 'pipe'] }));
    } catch (error) {
      throw new Error('迁移演练未能确认原文件保持完整：' + service, { cause: error });
    }
  }
}

export function rehearseMigration(directory, revision, backup, config, run, options = {}) {
  const stage = mkdtempSync(join(dirname(backup), 'migration-preflight-'));
  const identity = 'zdm_acceptance_check_' + randomBytes(6).toString('hex');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(COMPOSE_|ZDM_)/.test(key)));
  const project = (args, options = {}) => run(stage, 'docker', [
    'compose', '-p', identity, '--env-file', '.env', '-f', 'docker-compose.yml', '-f', 'preflight.yml', ...args,
  ], { env, ...options });
  const compose = (...args) => project(args);
  const mysql = (query, options = {}) => project([
    'exec', '-T', 'mysql', 'sh', '-ec',
    'export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --quick -N -B -u "$MYSQL_USER" "$MYSQL_DATABASE" "$@"',
    'mysql', ...(query ? ['-e', query] : []),
  ], options);

  const ledgerTag = identity+'-ledger:latest';
  const imageId = () => run(stage,'docker',['image','ls','--no-trunc','--filter','reference='+ledgerTag,'-q'],{env});
  let ledgerImage;
  let created = false;
  try {
    run(directory, 'git', ['archive', '-o', join(stage, 'candidate.tar'), revision]);
    run(stage, 'tar', ['-xf', 'candidate.tar']);
    run(stage, process.execPath, ['dev/init-env.mjs', '5274', '8281'], { env });
    const historicalMigrations = config.services.backend.volumes.filter((mount) =>
      mount.type === 'bind' && mount.read_only &&
      /\/db\/migration\/V(5|132)__[^/]+\.sql$/.test(mount.target));
    const unbound = [
      'services:',
      '  backend:',
      '    ports: !reset []',
      '    volumes: ' + JSON.stringify(historicalMigrations),
      'volumes:',
      '  ledger:',
      '    labels: !reset {}',
    ].join('\n');
    writeFileSync(join(stage, 'preflight.yml'), unbound + '\n');
    const isolated = JSON.parse(compose('config', '--format', 'json'));
    checkIsolation(isolated, identity, stage, historicalMigrations);
    created = true;
    compose('up', '-d', '--no-deps', '--wait', 'mysql');
    withFile(backup, 'r', fd => mysql(null, { stdio: [fd, 'pipe', 'pipe'] }));

    const catalog = beginsCatalogCutover(stage, mysql);
    const slabs = beginsSlabCutover(stage, mysql);
    const startMinute = Math.floor(Date.now() / 60000);
    const observer = identity + '_rows';
    const reset = beginsStoreProductReset(stage, mysql, options);
    if (reset && (catalog || slabs)) throw Error('独立商品换号迁移须在门店商品重置前完成');
    const detach = options.migrations?.includes(detachmentFile);
    const verifyFile = () => {
      const file = join(stage, detachmentFile);
      if (!lstatSync(file).isFile()) throw Error('V199 必须是普通迁移文件');
      verifyDetachment(options.migrations, createHash('sha256').update(readFileSync(file)).digest('hex'));
    };
    if (detach) {
      if (reset || catalog || slabs) throw Error('V199 不允许与重置或换号迁移同时执行');
      verifyFile();
    }
    let queries, expectedColumns;
    if (reset) {
      runStoreProductFlyway(project, true);
      const proof = prepareStoreProductResetProof(mysql);
      const start = storeProductResetClock(mysql);
      const resetSql = readFileSync(join(stage, 'backend/audit/reset-store-product-data.sql'),'utf8');
      mysql('SET @reset_store_product_database=DATABASE();\n' + resetSql);
      const window = {start, end: storeProductResetClock(mysql)};
      runStoreProductFlyway(project);
      verifyStoreProductResetProof(mysql, proof, window);
    } else {
      const columns = schemaColumns(mysql);
      if (detach) expectedColumns = retainedColumns(mysql, columns);
      queries = snapshotQueries(expectedColumns ?? columns, observer);
      captureRows(stage, mysql, queries.before, 'before.rows');
      const callbacks = join(stage, 'backend/src/main/resources/db/migration');
      writeFileSync(join(callbacks, 'afterMigrate__zz_' + identity + '.sql'), queries.callback, { flag: 'wx', mode: 0o600 });
    }
    compose('build', 'ledger');
    ledgerImage=imageId();
    if (!/^sha256:[a-f0-9]{64}$/.test(ledgerImage)) throw Error('未定位本次演练的独占账本镜像');
    copyFiles(directory, stage, run, project);
    compose('up', '-d', '--no-deps', 'ledger', 'backend');
    const health = compose('exec', '-T', 'backend', 'curl', '--fail', '--silent', '--show-error', '--max-time', '3',
      '--retry', '100', '--retry-delay', '2', '--retry-all-errors', 'http://127.0.0.1:8080/actuator/health');
    if (JSON.parse(health).status !== 'UP') throw new Error('迁移演练的候选后端未通过健康检查。');
    verifyFiles(stage, project);
    if (reset) return;
    if (detach) {
      verifyFile();
      checkDetachmentResult(mysql, expectedColumns, schemaColumns(mysql), observer);
    }
    captureRows(stage, mysql, queries.after, 'after.rows');
    try {
      run(stage, 'cmp', ['-s', 'before.rows', 'after.rows']);
    } catch (error) {
      if (!catalog && !slabs) throw new Error('迁移演练未能确认已有数据保持一致，暂未更新 5274。', { cause: error });
    }
    if (catalog || slabs) {
      // This second schema exists only on the isolated rehearsal server. The candidate account
      // has grants on its own database only. Restore and verify the baseline independently.
      const schema = identity + '_expected';
      const root = (database, sql, options = {}) => project([
        'exec','-T','mysql','sh','-ec',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql --quick -N -B -u root "$@"',
        'mysql', ...(database ? [database] : []), ...(sql ? ['-e',sql] : []),
      ],options);
      root(null,'CREATE DATABASE `' + schema + '`');
      const reference = (sql,options) => {
        if (!sql || Buffer.byteLength(sql) < 32000) return root(schema,sql,options);
        const file = join(stage,'proof-query.sql');
        writeFileSync(file,sql,{mode:0o600});
        return withFile(file,'r',fd => root(schema,null,{stdio:[fd,'pipe','pipe']}));
      };
      withFile(backup,'r', fd => reference(null,{stdio:[fd,'pipe','pipe']}));
      captureRows(stage,reference,queries.before,'proof-original.rows');
      run(stage,'cmp',['-s','before.rows','proof-original.rows']);
      const endMinute = Math.floor(Date.now()/60000);
      if (catalog) projectCatalogIds(reference,mysql,startMinute,endMinute);
      if (slabs) projectCatalogIds(reference,mysql,startMinute,endMinute,true);
      captureRows(stage,reference,queries.before,'proof-expected.rows');
      try {
        run(stage,'cmp',['-s','proof-expected.rows','after.rows']);
      } catch (mismatch) {
        throw new Error('商品换号后存在未获准的字段变化或关联错误，暂未更新 5274。',{cause:mismatch});
      }
    }
  } finally {
    if (created) {
      try {
        compose('down', '--volumes');
        const id=imageId(); // A failed build can still have published the task tag.
        if (id) {
          const format='{{json .RepoTags}}\n{{index .Config.Labels "com.docker.compose.project"}}\n{{index .Config.Labels "com.docker.compose.service"}}';
          const [tags,project,service]=run(stage,'docker',['image','inspect','--format',format,id],{env}).split('\n');
          if ((ledgerImage && id!==ledgerImage) || !/^sha256:[a-f0-9]{64}$/.test(id) ||
              project!==identity || service!=='ledger' || JSON.stringify(JSON.parse(tags))!==JSON.stringify([ledgerTag]) ||
              run(stage,'docker',['ps','-aq','--filter','ancestor='+id],{env}))
            throw Error('演练镜像的身份或引用已变化');
          run(stage,'docker',['image','rm',id],{env});
        }
      } catch (error) {
        throw new Error('迁移演练环境尚未完成清理：' + stage, { cause: error });
      }
    }
    rmSync(stage, { recursive: true, force: true });
  }
}
