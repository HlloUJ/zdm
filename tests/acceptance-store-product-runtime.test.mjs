import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { storeKeyMigration } from '../dev/acceptance-store-product-reset.mjs';
import { runStoreProductFlyway, storeProductRuntime } from '../dev/acceptance-store-product-runtime.mjs';

const previous='a'.repeat(40), candidate='b'.repeat(40);
const hash=input=>createHash('sha256').update(input).digest('hex');

function fixture(t, request={project:'mock',database:'sample'}) {
  const directory=mkdtempSync(join(tmpdir(),'zdm-store-cutover-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const privateDir=join(directory,'.private'), common=join(directory,'common'), backups=join(common,'zdm-acceptance-data');
  mkdirSync(privateDir); mkdirSync(backups,{recursive:true});
  const plist=join(privateDir,'app.plist'), journal=join(privateDir,'store-product-cutover.json');
  writeFileSync(plist,'test service');
  writeFileSync(join(common,'zdm-acceptance.json'),JSON.stringify({revision:previous}));
  let version=0, head=previous, frontend=true, backend=true, contents='old business', seq=0, restores=0;
  let migrations=storeKeyMigration;
  const settings={project:'mock',database:'sample',volumes:{database:'fixture-volume'}};
  const recordBackup=()=>{
    const path=join(backups,'snapshot-'+(++seq)+'.sql');
    writeFileSync(path,contents);
    return path;
  };
  const git=(cmd,...args)=>{
    if(cmd==='rev-parse') return args.includes('HEAD') ? head : common;
    if(cmd==='ls-tree') return args.includes(candidate) ? storeKeyMigration : '';
    if(cmd==='diff') return migrations;
    throw Error(cmd);
  };
  const compose=(cmd)=>{
    if(cmd==='ps') return backend ? 'fixture-backend' : '';
    if(cmd==='stop') {backend=false;return '';}
    throw Error(cmd);
  };
  const run=(dir,cmd,args,options)=>{
    if(cmd==='plutil') return args.includes('Label') ? 'com.zdm.local.acceptance-5274' : directory;
    if(cmd==='launchctl'){
      if(args[0]==='print'){
        if(!frontend) throw Error('Could not find service');
        return 'path = '+plist;
      }
      if(args[0]==='bootout') {frontend=false;return '';}
      if(args[0]==='bootstrap') {frontend=true;return '';}
    }
    if(cmd==='docker' && args.includes('restore')) {
      contents=readFileSync(options.stdio[0],'utf8');
      version=0; restores++; return '';
    }
    if(cmd==='docker' && options.input.includes('flyway_schema_history')) return String(version);
    throw Error(cmd+' '+args.join(' '));
  };
  const runtime=storeProductRuntime({directory,request,settings,git,compose,run,recordBackup,
    checkBindings(){},checkRunningBindings(){}});
  function stop(){
    assert.equal(runtime.prepare(previous,candidate),true);
    runtime.beforeSwitch(previous,candidate);
    assert.equal(backend,false);
    assert.equal(frontend,false);
  }
  function mark(phase, extra={}) {
    const entry=JSON.parse(readFileSync(journal,'utf8'));
    writeFileSync(journal,JSON.stringify({...entry,...extra,phase}));
  }
  return {runtime,stop,mark,journal,privateDir,common,recordBackup,entry:()=>JSON.parse(readFileSync(journal,'utf8')),
    get contents(){return contents;}, get restores(){return restores;}, get running(){return frontend || backend;},
    setState(){head=candidate;contents='new business';version=1;}, start(){backend=frontend=true;},
    setVersion(v){version=v;}, setMigrations(s){migrations=s;},
  };
}

test('only the approved store, database and sole pending migration may stop 5274',t=>{
  const bad=fixture(t,{project:'other',database:'sample'});
  assert.throws(()=>bad.runtime.prepare(previous,candidate),/不匹配/);
  assert.ok(bad.running);
  const f=fixture(t);
  f.setMigrations(storeKeyMigration+'\nbackend/src/main/resources/db/migration/V187__next.sql');
  assert.throws(()=>f.runtime.prepare(previous,candidate),/仅新增 V186/);
  f.setMigrations(storeKeyMigration); f.setVersion(1);
  assert.throws(()=>f.runtime.prepare(previous,candidate),/重复重置/);
  assert.equal(existsSync(f.journal),false);
});

test('a pre-opening crash restores only from its checked frozen dump and preserves the failed database',t=>{
  const f=fixture(t);
  f.stop();
  const backup=f.recordBackup();
  f.mark('migrating',{backup,sha256:hash('old business')});
  f.setState();
  f.runtime.protectRollback(previous,candidate);
  assert.equal(f.contents,'old business');
  assert.equal(f.restores,1);
  const entry=f.entry();
  assert.equal(entry.phase,'restored');
  assert.equal(entry.failedAt,'migrating');
  assert.equal(readFileSync(entry.failedSnapshot,'utf8'),'new business');
  assert.equal(readFileSync(entry.restored,'utf8'),'old business');
  f.runtime.protectRollback(previous,candidate);
  assert.equal(f.restores,1);
  f.runtime.published(previous);
  assert.equal(existsSync(f.journal),false);
  assert.ok(readdirSync(f.privateDir).some(file=>file.startsWith('store-product-cutover-'+candidate)));
});

test('tampering with the frozen backup leaves the failed database offline',t=>{
  const f=fixture(t); f.stop();
  const backup=f.recordBackup();
  f.mark('resetting',{backup,sha256:hash('old business')});
  f.setState(); writeFileSync(backup,'different');
  assert.throws(()=>f.runtime.protectRollback(previous,candidate),/摘要异常/);
  assert.equal(f.contents,'new business'); assert.equal(f.restores,0);
  assert.equal(f.running,false);
});

test('once opening might have admitted writes, recovery stops and retains them',t=>{
  const f=fixture(t); f.stop();
  const backup=f.recordBackup();
  f.mark('opening',{backup,sha256:hash('old business')}); f.setState(); f.start();
  assert.throws(()=>f.runtime.protectRollback(previous,candidate),/可能新增/);
  assert.equal(f.contents,'new business'); assert.equal(f.restores,0); assert.equal(f.running,false);
  const entry=f.entry();
  assert.equal(entry.phase,'held-after-opening');
  assert.equal(readFileSync(entry.preserved,'utf8'),'new business');
  assert.throws(()=>f.runtime.protectRollback(previous,candidate),/可能新增/);
  assert.equal(f.entry().preserved,entry.preserved);
});

test('missing cutover journal does not allow old code to reopen a migrated database',t=>{
  const f=fixture(t);
  f.setVersion(1);
  assert.throws(()=>f.runtime.reload([storeKeyMigration],()=>assert.fail('writer opened')),/禁止启动旧版/);
});

test('Flyway runner requires its explicit completion marker and excludes diagnostics containing connection secrets',()=>{
  const calls=[];
  const project=(args,options)=>{
    calls.push({args,options});
    return 'ZDM-V186-FLYWAY-'+args.at(-1);
  };
  runStoreProductFlyway(project,true); runStoreProductFlyway(project);
  assert.deepEqual(calls.map(call=>call.args.at(-1)),['inspect','migrate']);
  assert.ok(calls.every(call=>call.args.includes('--no-deps') && !call.args.includes('--service-ports')));
  assert.ok(calls.every(call=>call.options.input.includes('Flyway.configure()') && !call.options.input.includes('SpringApplication')));
  assert.throws(()=>runStoreProductFlyway(()=>''),/离线 V186 迁移失败/);
  assert.throws(()=>runStoreProductFlyway(()=>{throw Error('password hide-me\nSQL State : 42000');}),error=>
    /42000/.test(error.message) && !/hide-me/.test(error.message));
});
