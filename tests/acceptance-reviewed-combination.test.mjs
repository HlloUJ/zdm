import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {reviewedDevelopment,storeProductCutoverOptions,verifyReviewedCombination} from '../dev/acceptance-reviewed-combination.mjs';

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
  const proposed={cutover,cwd:'/',commonDir:directory,main,state,branch:'work',revision,tasks:[{branch:'work',revision}]};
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

test('an unrelated or missing validation receipt cannot authorise a reviewed publication', t => {
  const common=mkdtempSync(join(tmpdir(),'reviewed-evidence-'));
  t.after(()=>rmSync(common,{recursive:true,force:true}));
  const check=run=>reviewedDevelopment('.', 'a'.repeat(40), common, 'b'.repeat(40), run);
  assert.throws(()=>check('invalid'),/运行编号无效/);
  assert.throws(()=>check('1700000000000-1234'),/不属于当前候选/);
});
