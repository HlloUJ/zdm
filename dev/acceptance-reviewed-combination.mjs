// Explicit offline store-product cutover only. Ordinary publication keeps its normal merge-tree rules.
import { realpathSync } from 'node:fs';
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

export function verifyReviewedCombination({cutover, cwd, commonDir, main, state, branch, revision, tasks, run}) {
  const dir = cutover.directory;
  const git = (...args) => run(dir, 'git', args);
  const receiptFor = task => task.branch + ' ' + task.revision;
  const otherTasks = list => list.filter(t=>t.branch!==branch).map(receiptFor).sort().join('\n');
  if (dir===realpathSync(cwd) || dir===realpathSync(state.directory) || realpathSync(git('rev-parse','--show-toplevel'))!==dir ||
      realpathSync(git('rev-parse','--path-format=absolute','--git-common-dir')) !== commonDir ||
      state.main!==main || !state.tasks.some(t=>t.branch===branch && t.revision!==revision) ||
      otherTasks(state.tasks)!==otherTasks(tasks)) throw Error('验收主线、其他任务或组合工作目录不符');
  const exact = () => {
    if (git('status','--porcelain') || git('rev-parse','HEAD')!==cutover.revision ||
        git('show','-s','--format=%P','HEAD')!==state.revision+' '+revision)
      throw Error('已审查的组合必须是干净的准确提交，父提交依次为当前 5274 和当前任务候选');
  };
  exact();
  if (git('diff','--name-only',state.revision,'HEAD','--','backend/src/main/resources/db/migration') !==
      'backend/src/main/resources/db/migration/V186__use_store_catalog_product_keys.sql')
    throw Error('本次门店商品切换只允许引入 V186 迁移');
  // Execute the verification policy from the published main revision against this exact merge.
  reviewedDevelopment(dir, main, commonDir, cutover.revision, cutover.combinationRun);
  exact();
  const proof = new EvidenceStore(commonDir);
  const report=proof.report('dev',{head:cutover.revision,base:main});
  if (!report || report.status!=='passed' || report.tree!==git('rev-parse','HEAD^{tree}') ||
      report.pending.length || !report.results.every(row=>proof.intact(row))) throw Error('组合验证回执不完整');
  for (const id of ['build','unit','e2e','backend']) {
    if (!report.results.some(row=>row.id===id && !row.args?.length)) {
      published(dir, ['run',id],main);
    }
  }
  exact();
  return {revision:cutover.revision, previous:state.revision, source:revision, verifiedRun:report.run};
}
