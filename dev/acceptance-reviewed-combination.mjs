// Reviewed previews extend a previously published combination. Database resets are a separate opt-in.
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { published } from './quality-entry.mjs';
import { EvidenceStore } from './quality/store.mjs';

export function storeProductCutoverOptions(command, args) {
  if (command !== 'publish' || args?.[0] !== '--reviewed-store-product-reset') return null;
  const [, directory, revision, project, database, sourceRun, combinationRun] = args;
  if (![5, 7].includes(args.length) || (args.length === 7 && ![sourceRun, combinationRun].every(id => /^\d{13}-[a-f0-9-]+$/.test(id))) || !directory || !/^[a-f0-9]{40}$/.test(revision) ||
      !/^[a-z0-9_-]+$/.test(project) || !/^[A-Za-z0-9_]+$/.test(database)) {
    throw Error('请指定已审查的组合工作目录、完整提交、验收 Compose 项目及数据库');
  }
  return {directory:realpathSync(directory), revision, project, database, sourceRun, combinationRun};
}

export function reviewedIncrementOptions(command, args) {
  if (command !== 'publish' || args?.[0] !== '--reviewed-increment') return null;
  const [, directory, revision, sourceRun, combinationRun] = args;
  if (args.length !== 5 || !directory || !/^[a-f0-9]{40}$/.test(revision) ||
      ![sourceRun, combinationRun].every(id => /^\d{13}-[a-f0-9-]+$/.test(id))) {
    throw Error('请指定增量组合工作目录、完整提交和源码、组合两份开发验证运行编号');
  }
  return {increment: true, directory: realpathSync(directory), revision, sourceRun, combinationRun};
}

export function verifyIncrement(git, state, sourceBefore, sourceAfter, proof) {
  const prior = [state.reviewedIncrement, state.reviewedStoreProductCutover].find(item => item?.revision === state.revision);
  if (!prior || prior.source !== sourceBefore || !/^\d{13}-[a-f0-9-]+$/.test(prior.verifiedRun || ''))
    throw Error('增量组合必须接续当前任务的已审查验收版本');
  const previousProof = proof.read(join(proof.root, 'runs', prior.verifiedRun + '.json'));
  if (previousProof?.run !== prior.verifiedRun || previousProof.standard !== 'V1.2' ||
      previousProof.head !== state.revision || previousProof.base !== state.main ||
      previousProof.tree !== git('rev-parse', state.revision + '^{tree}') ||
      previousProof.phase !== 'dev' || previousProof.status !== 'passed' ||
      previousProof.pending?.length !== 0 || !previousProof.planned?.length ||
      !previousProof.planned.every(id => previousProof.results.some(row => row.id === id)) ||
      ![...previousProof.results, ...(previousProof.inherited || [])].every(row => proof.intact(row)))
    throw Error('增量组合的基线缺少原始开发验证回执');

  const paths = (from, to) => new Set(git('diff','--no-renames','--name-only','-z',from,to).split('\0').filter(Boolean));
  const taskChanges = paths(sourceBefore, sourceAfter);
  const combinedChanges = paths(state.revision, 'HEAD');
  if ([...taskChanges, ...combinedChanges].some(file => /^backend\/src\/main\/(?:resources|java)\/db\/migration\//.test(file)))
    throw Error('普通增量组合不得引入或修改数据库迁移');
  if ([...combinedChanges].some(file => !taskChanges.has(file)))
    throw Error('增量组合包含本次任务改动之外的文件');

  const previousDifferences = paths(sourceBefore, state.revision);
  for (const file of paths(sourceAfter, 'HEAD')) {
    if (taskChanges.has(file) && !previousDifferences.has(file))
      throw Error('增量组合未原样保留本次任务文件：' + file);
  }
}

// An explicitly supplied run must also pass the published validator's current-input and
// log-integrity check. This lets the two isolated checkouts finish their full gates independently.
export function reviewedDevelopment(directory, base, common, head, runId) {
  if (!runId) return published(directory, ['dev'], base);
  if (!/^\d{13}-[a-f0-9-]+$/.test(runId)) throw Error('开发验证运行编号无效');
  const report = new EvidenceStore(common).report('dev', {head, base});
  if (report?.run !== runId || report.standard !== 'V1.2' || report.status !== 'passed' ||
      report.head !== head || report.base !== base || report.pending.length) {
    throw Error('指定开发验证尚未通过或不属于当前候选及主线');
  }
  published(directory, ['assert-dev'], base);
}

export function verifyReviewedCombination({candidate, cwd, commonDir, main, state, branch, revision, tasks, run}) {
  const dir = candidate.directory;
  const git = (...args) => run(dir, 'git', args);
  const receiptFor = task => task.branch + ' ' + task.revision;
  const otherTasks = list => list.filter(t=>t.branch!==branch).map(receiptFor).sort().join('\n');
  if (dir===realpathSync(cwd) || dir===realpathSync(state.directory) || realpathSync(git('rev-parse','--show-toplevel'))!==dir ||
      realpathSync(git('rev-parse','--path-format=absolute','--git-common-dir')) !== commonDir ||
      state.main!==main || !state.tasks.some(t=>t.branch===branch && t.revision!==revision) ||
      otherTasks(state.tasks)!==otherTasks(tasks)) throw Error('验收主线、其他任务或组合工作目录不符');
  const exact = () => {
    if (git('status','--porcelain') || git('rev-parse','HEAD')!==candidate.revision ||
        git('show','-s','--format=%P','HEAD')!==state.revision+' '+revision)
      throw Error('已审查的组合必须是干净的准确提交，父提交依次为当前 5274 和当前任务候选');
  };
  exact();
  const proof = new EvidenceStore(commonDir);
  if (candidate.increment) {
    verifyIncrement(git, state, state.tasks.find(task => task.branch === branch).revision, revision, proof);
  } else if (git('diff','--name-only',state.revision,'HEAD','--','backend/src/main/resources/db/migration') !==
      'backend/src/main/resources/db/migration/V186__use_store_catalog_product_keys.sql') {
    throw Error('本次门店商品切换只允许引入 V186 迁移');
  }
  // Execute the verification policy from the published main revision against this exact merge.
  reviewedDevelopment(dir, main, commonDir, candidate.revision, candidate.combinationRun);
  exact();
  const report=proof.report('dev',{head:candidate.revision,base:main});
  if (!report || report.status!=='passed' || report.tree!==git('rev-parse','HEAD^{tree}') ||
      report.pending.length || !report.results.every(row=>proof.intact(row))) throw Error('组合验证回执不完整');
  for (const id of ['build','unit','e2e','backend']) {
    if (!report.results.some(row=>row.id===id && !row.args?.length)) {
      published(dir, ['run',id],main);
    }
  }
  exact();
  return {revision:candidate.revision, previous:state.revision, source:revision, verifiedRun:report.run};
}
