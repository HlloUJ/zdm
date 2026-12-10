import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {reviewedDevelopment,reviewedIncrementOptions,storeProductCutoverOptions,verifyIncrement,verifyReviewedCombination} from '../dev/acceptance-reviewed-combination.mjs';

test('ordinary preview updates and recovery do not arm the database reset', () => {
  for (const action of ['publish','sync','recover']) assert.equal(storeProductCutoverOptions(action,[]),null);
  assert.equal(storeProductCutoverOptions('recover',['--reviewed-store-product-reset']),null);
  assert.throws(()=>storeProductCutoverOptions('publish',['--reviewed-store-product-reset']),/完整提交/);
});

test('an explicitly reviewed preview requires its exact previous version and task revision as parents', () => {
  const directory=realpathSync('.');
  const candidate='f'.repeat(40);
  const cutover=storeProductCutoverOptions('publish',['--reviewed-store-product-reset',directory,candidate,'preview','preview']);
  const inputs=['--reviewed-store-product-reset',directory,candidate,'preview','preview'];
  const runId='1700000000000-1234';
  assert.equal(storeProductCutoverOptions('publish',[...inputs, runId, runId]).combinationRun,runId);
  assert.throws(()=>storeProductCutoverOptions('publish',[...inputs, runId]),/请指定/);
  const previous='a'.repeat(40);
  const revision='b'.repeat(40);
  const main='c'.repeat(40);
  const state={directory:'/',revision:previous,main,tasks:[{branch:'work',revision:previous}]};
  const proposed={candidate:cutover,cwd:'/',commonDir:directory,main,state,branch:'work',revision,tasks:[{branch:'work',revision}]};
  const run=(dir,bin,args)=>{
    assert.equal(dir,directory); assert.equal(bin,'git');
    if (args[0]==='status') return '';
    if (args[0]==='rev-parse') return args[1]==='HEAD'?candidate:directory;
    if (args[0]==='show') return previous+' '+main;
    assert.fail('parent rejection must occur before validation, rehearsal or live writes');
  };
  assert.throws(()=>verifyReviewedCombination({...proposed,run}),/双亲|父提交/);
  assert.throws(()=>verifyReviewedCombination({...proposed,run,tasks:[...proposed.tasks,{branch:'another',revision:main}]}),/其他任务/);
});

test('a reviewed increment has no database target and requires two exact proof IDs', () => {
  const args=['--reviewed-increment','.', 'b'.repeat(40),'1700000000000-1234','1700000000001-5678'];
  const increment=reviewedIncrementOptions('publish',args);
  assert.equal(increment.increment,true);
  assert.equal(increment.sourceRun,args[3]);
  assert.equal(increment.combinationRun,args[4]);
  assert.equal(storeProductCutoverOptions('publish',args),null);
  assert.equal(reviewedIncrementOptions('recover',args),null);
  assert.throws(()=>reviewedIncrementOptions('publish',args.slice(0,-1)),/两份开发验证/);
  assert.throws(()=>reviewedIncrementOptions('publish',[...args,'database']),/两份开发验证/);
});

test('an unrelated or missing validation receipt cannot authorise a reviewed publication', t => {
  const common=mkdtempSync(join(tmpdir(),'reviewed-evidence-'));
  t.after(()=>rmSync(common,{recursive:true,force:true}));
  const check=run=>reviewedDevelopment('.', 'a'.repeat(40), common, 'b'.repeat(40), run);
  assert.throws(()=>check('invalid'),/运行编号无效/);
  assert.throws(()=>check('1700000000000-1234'),/不属于当前候选/);
});

function incrementFixture() {
  const verifiedRun = '1700000000000-1234';
  const state = {revision: 'previous', main: 'main', reviewedStoreProductCutover: {
    revision: 'previous', source: 'sourceBefore', verifiedRun,
  }};
  const report = {
    run: verifiedRun, head: 'previous', base: 'main', tree: 'baseline-tree',
    standard: 'V1.2', phase: 'dev', status: 'passed', pending: [],
    planned: ['unit'], results: [{id: 'unit', status: 'passed'}],
  };
  const paths = {
    'sourceBefore:sourceAfter': ['shared', 'task-only'],
    'previous:HEAD': ['shared', 'task-only'],
    'sourceBefore:previous': ['shared', 'other-task'],
    'sourceAfter:HEAD': ['shared', 'other-task'],
  };
  const git = (command, ...args) => {
    if (command === 'rev-parse') return 'baseline-tree';
    assert.deepEqual([command,...args.slice(0,-2)], ['diff','--no-renames','--name-only','-z']);
    return paths[args.slice(-2).join(':')].join('\0');
  };
  const proof = {root: '/proof', read: () => report, intact: row => row.status === 'passed'};
  return {state, report, paths, verify: () => verifyIncrement(git, state, 'sourceBefore', 'sourceAfter', proof)};
}

test('a normal increment accepts only changes on its original proven combination', () => {
  const {state, report, verify} = incrementFixture();
  verify();
  state.reviewedIncrement = state.reviewedStoreProductCutover;
  delete state.reviewedStoreProductCutover;
  verify();
  state.reviewedIncrement.source = 'someone-else';
  assert.throws(verify, /接续当前任务/);
  state.reviewedIncrement.source = 'sourceBefore';
  report.results = [];
  assert.throws(verify, /原始开发验证回执/);
  report.results = [{id: 'unit', status: 'failed'}];
  assert.throws(verify, /原始开发验证回执/);
});

test('increment reconciliation preserves unrelated files, task-only files and the migration set', () => {
  for (const [range, file, error] of [
    ['previous:HEAD', 'other-task', /任务改动之外/],
    ['sourceAfter:HEAD', 'task-only', /未原样保留/],
    ['sourceBefore:sourceAfter', 'backend/src/main/resources/db/migration/V187__whatever.sql', /数据库迁移/],
    ['previous:HEAD', 'backend/src/main/java/db/migration/V187__Example.java', /数据库迁移/],
  ]) {
    const {paths, verify} = incrementFixture();
    paths[range].push(file);
    assert.throws(verify, error);
  }
});
