import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, readSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { prepareStoreProductResetProof, storeKeyMigration, storeProductResetClock, verifyStoreProductResetProof } from './acceptance-store-product-reset.mjs';

const pendingVersion = "SELECT COUNT(*) FROM flyway_schema_history WHERE version='186'";
const livePhases = ['opening', 'serving', 'held-after-opening'];
const migrationRunner = `import org.flywaydb.core.Flyway;
public class StoreKeyFlyway {
  public static void main(String[] args) {
    var flyway = Flyway.configure().locations("classpath:db/migration")
        .dataSource(System.getenv("ZDM_DB_URL"), System.getenv("ZDM_DB_USERNAME"), System.getenv("ZDM_DB_PASSWORD")).load();
    var pending = flyway.info().pending();
    if (pending.length != 1 || !"186".equals(pending[0].getVersion().toString())) {
      throw new IllegalStateException("expected exactly one pending migration: V186");
    }
    if ("inspect".equals(System.getenv("CUTOVER_FLYWAY_MODE"))) {
      System.out.println("ZDM-V186-FLYWAY-inspect");
      return;
    }
    var result = flyway.migrate();
    if (!result.success || result.migrationsExecuted != 1) throw new IllegalStateException("V186 did not complete");
    flyway.validate();
    System.out.println("ZDM-V186-FLYWAY-migrate");
  }
}`;

// Use the same Maven plugin and resolved dependency graph as the application. Only the
// plain Java main is launched. A container-private source copy includes private migration mounts.
const migrateCommand = `set -eu
work=$(mktemp -d)
mkdir -p "$work/src"
cp pom.xml "$work/"
cp -R src/main "$work/src/"
cd "$work"
cat >src/main/java/StoreKeyFlyway.java
export CUTOVER_FLYWAY_MODE="$1"
if [ "$1" = migrate ]; then set -- -o; else set --; fi
mvn "$@" -B --no-transfer-progress -Dmaven.test.skip=true -Dspring-boot.run.main-class=StoreKeyFlyway spring-boot:run`;

export function runStoreProductFlyway(project, dryRun = false) {
  const mode=dryRun ? 'inspect' : 'migrate';
  try {
    const output=project(['run','--rm','--no-deps','-T','--entrypoint','sh','backend','-ec',migrateCommand,'cutover',mode],
      {input:migrationRunner,stdio:['pipe','pipe','pipe']});
    if (!output.split('\n').includes('ZDM-V186-FLYWAY-'+mode)) throw Error('missing migration receipt');
  } catch (error) {
    // Maven/JDBC exceptions can contain connection details. Only include safe diagnostic codes.
    const codes = String(error.message).match(/(?:SQL State\s*:\s*[0-9A-Z]{5}|Error Code\s*:\s*\d+|error [0-9]{3,5})/gi) || [];
    throw Error('候选 Flyway ' + (dryRun ? '依赖或 V186 检查' : '离线 V186 迁移') + '失败' +
      (codes.length ? '（'+[...new Set(codes)].join('，')+'）' : ''));
  }
}

function expectedSummary(proof) {
  const tables = Object.fromEntries(Object.entries(proof.tables).map(([table,{count,sha256}])=>[table,{count,sha256}]));
  return {tables, releasedMediaCount:proof.releasedMedia.length,
    sha256:createHash('sha256').update(JSON.stringify(tables)).digest('hex')};
}

function digest(path) {
  const hash = createHash('sha256'), buffer = Buffer.alloc(1024 * 1024);
  const fd = openSync(path, 'r');
  try {
    let n;
    while ((n = readSync(fd,buffer,0,buffer.length,null))) hash.update(buffer.subarray(0,n));
  } finally { closeSync(fd); }
  return hash.digest('hex');
}

function syncDirectory(path) {
  const fd = openSync(path, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

export function storeProductRuntime({directory, run, settings, request, git, compose, recordBackup, checkBindings, checkRunningBindings}) {
  const privateDir = join(directory,'.private'), journal = join(privateDir,'store-product-cutover.json');
  const gui = 'gui/' + process.getuid(), service = 'com.zdm.local.acceptance-5274', label = gui + '/' + service;
  const runtimeState = () => JSON.parse(readFileSync(join(git('rev-parse','--path-format=absolute','--git-common-dir'),'zdm-acceptance.json'),'utf8'));
  const read = () => existsSync(journal) ? JSON.parse(readFileSync(journal,'utf8')) : null;
  let prepared;

  function write(entry, phase, extra = {}) {
    const updated = {...entry,...extra,phase};
    const next = journal + '.next';
    const fd = openSync(next,'w',0o600);
    try { writeFileSync(fd,JSON.stringify(updated,null,2)); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(next,journal); syncDirectory(privateDir);
    return updated;
  }
  function archive(entry, phase) {
    write(entry,phase);
    renameSync(journal,join(privateDir,'store-product-cutover-' + entry.candidate + '-' + Date.now() + '.json'));
    syncDirectory(privateDir);
  }
  function mysql(sql) {
    return run(directory,'docker',['compose','exec','-T','mysql','sh','-ec',
      'test "$MYSQL_DATABASE" = "$1"; export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql --quick --batch --raw --skip-column-names -u "$MYSQL_USER" "$MYSQL_DATABASE"',
      'cutover',settings.database],{input:sql});
  }
  function assertScope(entry) {
    if (entry.project!==settings.project || entry.database!==settings.database || entry.volume!==settings.volumes.database)
      throw Error('门店商品切换日志与 5274 的项目、数据库或持久卷不符');
    checkBindings();
  }
  function frontend() {
    try { return run(directory,'launchctl',['print',label]); }
    catch (error) { if (/could not find service|no such process|service not found/i.test(error.message)) return ''; throw error; }
  }
  function plist() {
    const path = frontend().split('\n').map(line=>line.trim()).find(line=>line.startsWith('path = '))?.slice(7);
    if (!path || run(directory,'plutil',['-extract','Label','raw',path])!==service ||
        realpathSync(run(directory,'plutil',['-extract','WorkingDirectory','raw',path]))!==realpathSync(directory))
      throw Error('无法核对 5274 前端启动文件');
    return realpathSync(path);
  }
  function stopped() {
    if (compose('ps','--status','running','-q','backend') || frontend())
      throw Error('5274 仍有前端或后端在运行，未进入停写状态');
  }
  function stop() {
    if (frontend()) run(directory,'launchctl',['bootout',label]);
    compose('stop','backend');
    stopped();
  }
  function startFrontend(entry) {
    if (!frontend()) run(directory,'launchctl',['bootstrap',gui,entry.plist]);
  }
  function checkCutoverTarget(previous,candidate) {
    if (!/^[0-9a-f]{40}$/.test(previous) || !/^[0-9a-f]{40}$/.test(candidate) ||
        git('ls-tree','--name-only',previous,storeKeyMigration) || git('ls-tree','--name-only',candidate,storeKeyMigration)!==storeKeyMigration ||
        git('diff','--name-only',previous,candidate,'--','backend/src/main/resources/db/migration','backend/src/main/java/db/migration')!==storeKeyMigration)
      throw Error('一次性门店商品重置只适用于仅新增 V186 的切换');
    if (mysql(pendingVersion)!=='0') throw Error('目标数据库已存在 V186 记录，拒绝重复重置');
  }

  function prepare(previous,candidate) {
    if (!request) return false;
    if (request.project!==settings.project || request.database!==settings.database || !/^[A-Za-z0-9_]+$/.test(request.database))
      throw Error('显式授权的 5274 项目或数据库不匹配');
    published(previous);
    if (read()) throw Error('已有待处理的门店商品切换日志');
    checkCutoverTarget(previous,candidate);
    prepared={previous,candidate,project:settings.project,database:settings.database,volume:settings.volumes.database};
    return true;
  }
  function beforeSwitch(previous,candidate) {
    if (!prepared) return;
    if (previous!==prepared.previous || candidate!==prepared.candidate || git('rev-parse','HEAD')!==previous)
      throw Error('切换源码与演练版本不符');
    assertScope(prepared);
    checkRunningBindings();
    const entry=write({...prepared,plist:plist()},'stopping');
    stop();
    write(entry,'stopped');
  }

  function hold(entry) {
    // As soon as starting a writer was attempted, the old dump is no longer a safe rollback target.
    stop(); checkRunningBindings(true,true);
    if (entry.phase!=='held-after-opening') {
      const preserved=recordBackup(true);
      entry=write(entry,'held-after-opening',{preserved});
    }
    throw Error('5274 已停写并保留开启服务后的数据库：'+entry.preserved+'。为保留可能新增的业务，禁止旧版自动恢复。');
  }
  function protectRollback(previous,candidate) {
    let entry=read();
    if (!entry) return;
    assertScope(entry);
    if (previous!==entry.previous || candidate!==entry.candidate) throw Error('拒绝使用与待处理日志不一致的版本恢复');
    if (livePhases.includes(entry.phase)) return hold(entry);
    if (entry.phase==='restored') return;
    if (entry.phase==='stopping' || entry.phase==='stopped' || entry.phase==='frozen') {
      // No destructive statement may run before 'resetting' is persisted.
      write(entry,'restored'); return;
    }
    if (!['resetting','migrating','verified','restoring'].includes(entry.phase)) throw Error('切换日志状态无法恢复');
    stopped(); checkRunningBindings(true,true);
    const backupDir=realpathSync(join(git('rev-parse','--path-format=absolute','--git-common-dir'),'zdm-acceptance-data'));
    if (!entry.backup || dirname(realpathSync(entry.backup))!==backupDir || digest(entry.backup)!==entry.sha256)
      throw Error('冻结备份路径或摘要异常，保持停写');
    if (entry.phase!=='restoring') {
      const failedSnapshot=recordBackup(true);
      entry=write(entry,'restoring',{failedSnapshot,failedSha256:digest(failedSnapshot),failedAt:entry.phase});
    }
    const fd=openSync(entry.backup,'r');
    try {
      run(directory,'docker',['compose','exec','-T','mysql','sh','-ec',
        'test "$MYSQL_DATABASE" = "$1"; export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql -u "$MYSQL_USER" "$MYSQL_DATABASE"',
        'restore',entry.database],{stdio:[fd,'ignore','pipe']});
    } finally { closeSync(fd); }
    const restored=recordBackup(true);
    if (digest(restored)!==entry.sha256 || mysql(pendingVersion)!=='0')
      throw Error('冻结备份恢复后的结构或数据摘要不符，保持停写。复核副本：'+restored);
    write(entry,'restored',{restored});
  }

  function reload(changed, openServices) {
    let entry=read();
    if (!entry) {
      if (changed.includes(storeKeyMigration)) {
        const head=git('rev-parse','HEAD');
        if (!git('ls-tree','--name-only',head,storeKeyMigration) && mysql(pendingVersion)!=='0')
          throw Error('当前数据库已有 V186，禁止启动旧版应用');
        if (prepared && head===prepared.candidate) throw Error('缺少停写切换日志');
      }
      return openServices();
    }
    assertScope(entry);
    const revision=git('rev-parse','HEAD');
    if (revision===entry.previous) {
      protectRollback(entry.previous,entry.candidate);
      entry=read(); startFrontend(entry);
      openServices(); return;
    }
    if (revision!==entry.candidate || entry.phase!=='stopped' || !prepared)
      throw Error('门店商品切换状态未就绪，拒绝开放写入');
    stopped(); checkRunningBindings(true,true);
    const backup=recordBackup(true);
    entry=write(entry,'frozen',{backup,sha256:digest(backup)});
    const proof=prepareStoreProductResetProof(mysql);
    const start=storeProductResetClock(mysql);
    entry=write(entry,'resetting',{expected:expectedSummary(proof),window:{start}});
    mysql("SET @reset_store_product_database='"+entry.database+"';\n"+readFileSync(join(directory,'backend/audit/reset-store-product-data.sql'),'utf8'));
    const window={start,end:storeProductResetClock(mysql)};
    entry=write(entry,'migrating',{window});
    runStoreProductFlyway((args,options)=>run(directory,'docker',['compose',...args],options));
    stopped();
    verifyStoreProductResetProof(mysql, proof, window);
    entry=write(entry,'verified',{verifiedTables:Object.keys(proof.tables).length});
    // The publisher's normal recovery handler may now stop/preserve but must never import the old backup.
    write(entry,'opening');
    startFrontend(entry);
    openServices();
    write(entry,'serving');
  }
  function published(revision) {
    const entry=read();
    if (!entry) return;
    const state=runtimeState();
    if (!state.pending && state.revision===revision &&
        ((entry.phase==='serving' && entry.candidate===revision) || (entry.phase==='restored' && entry.previous===revision)))
      archive(entry,entry.phase==='serving'?'complete':'rolled-back');
  }
  function check() {
    const entry=read();
    if (!entry) return;
    const head=git('rev-parse','HEAD');
    published(head);
    if (!read()) return;
    if ((entry.phase==='serving' && head===entry.candidate) || (entry.phase==='restored' && head===entry.previous)) return;
    throw Error('5274 门店商品切换待恢复：'+entry.phase);
  }
  return {prepare,beforeSwitch,reload,protectRollback,published,check};
}
