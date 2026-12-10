import test from 'node:test';
import assert from 'node:assert/strict';
import {realpathSync} from 'node:fs';
import {storeProductCutoverOptions,verifyReviewedCombination} from '../dev/acceptance-reviewed-combination.mjs';

test('ordinary preview updates and recovery do not arm the database reset', () => {
  for (const action of ['publish','sync','recover']) assert.equal(storeProductCutoverOptions(action,[]),null);
  assert.equal(storeProductCutoverOptions('recover',['--reviewed-store-product-reset']),null);
  assert.throws(()=>storeProductCutoverOptions('publish',['--reviewed-store-product-reset']),/完整提交/);
});

test('an explicitly reviewed preview requires its exact previous version and task revision as parents', () => {
  const directory=realpathSync('.');
  const candidate='f'.repeat(40);
  const cutover=storeProductCutoverOptions('publish',['--reviewed-store-product-reset',directory,candidate,'preview','preview']);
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
