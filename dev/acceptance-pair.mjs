import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

const full = /^[0-9a-f]{40}$/;
const frontend = /^(?:src\/.+\.(?:vue|ts)|tests\/e2e\/.+\.ts|docs\/ui\/operation-feedback-registry\.json)$/;
const match = (a, b) => a?.branch === b.branch && a.revision === b.revision;
const sides = pair => [pair.parent, pair.child];

// Only a published, one-level dependency may be revised this way. The merge is
// a local verification artifact. Neither source branch is advanced by it.
export function pairOptions(command, args) {
  if (!args?.includes('--resolve-with')) return;
  const [flag, branch, peer, directory, revision] = args;
  if (command !== 'publish' || flag !== '--resolve-with' || args.length !== 5 ||
      !branch || !directory || !full.test(peer) || !full.test(revision))
    throw Error('请使用 publish --resolve-with <另一分支> <已发布提交> <组合目录> <组合提交>');
  return { branch, peer, directory: realpathSync(directory), revision };
}

export function checkPairWorkspace(request, cwd, state, inRepo, source) {
  const dir = request.directory;
  const git = inRepo(dir);
  const branch = git('branch', '--show-current');
  if ([realpathSync(cwd), realpathSync(state.directory)].includes(dir) ||
      !branch || branch === 'main' || state.tasks.some(t => t.branch === branch) ||
      realpathSync(git('rev-parse', '--show-toplevel')) !== dir ||
      git('rev-parse', 'HEAD') !== request.revision ||
      git('show', '-s', '--format=%P', 'HEAD') !== request.peer + ' ' + source)
    throw Error('必须在独立的干净组合目录验证，父提交依次为已发布的另一方和当前候选');
}

// Compare with Git's actual automatic result. Only regular files that both
// sides changed and Git reported as conflicted may have manual resolutions.
function checkResolution(cwd, git, peer, source, revision, base, paths) {
  const r = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', '-z', peer, source],
    { cwd, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (r.error || ![0, 1].includes(r.status)) throw r.error || Error('无法核对自动组合结果');
  const [tree, ...conflicts] = r.stdout.split('\0\0')[0].split('\0').filter(Boolean);
  const changed = new Set(paths(tree, revision));
  const left = new Set(paths(base, peer));
  const right = new Set(paths(base, source));
  if (!full.test(tree) || (r.status === 1 && !conflicts.length) || changed.size !== conflicts.length ||
      conflicts.some(path => !changed.has(path) || !frontend.test(path) || !left.has(path) || !right.has(path) ||
        ![base, peer, source, revision].every(ref =>
          git('ls-tree', ref, '--', ':(literal)' + path).startsWith('100644 blob '))))
    throw Error('组合只能解决双方共同修改的前端文件冲突，其他内容必须与自动合并结果一致');
  git('diff', '--check', peer, revision);
}

export function updatePairs({ state, tasks, request, branch, cwd, main, git, ancestor, paths }) {
  const pairs = (state.verifiedPairs || []).filter(pair => !sides(pair).every(side => ancestor(side.revision, main)));
  if (!request) return pairs;
  const other = tasks.find(t => t.branch === request.branch && t.revision === request.peer);
  const previous = state.tasks.find(t => t.branch === branch);
  const next = tasks.find(t => t.branch === branch);
  if (!other || !previous || !next || other.branch === branch || previous.revision === next.revision ||
      !paths(previous.revision, next.revision).every(p => frontend.test(p)))
    throw Error('仅允许已发布的一层依赖双方进行纯前端返工');
  const prior = pairs.find(pair => sides(pair).some(t => t.branch === branch));
  const original = prior?.original ?? previous;
  const [parent, child] = original.branch === branch ? [next, other] : [other, next];
  if (!match(child.dependsOn, original) || original.dependsOn || parent.dependsOn ||
      (prior && !sides(prior).some(t => match(t, other))) ||
      ![original, previous, other].every(t => ancestor(t.revision, state.revision)))
    throw Error('组合双方必须对应 5274 已验证的前置任务和直接依赖方');
  checkResolution(cwd, git, other.revision, next.revision, request.revision, original.revision, paths);
  return [...pairs.filter(pair => pair !== prior),
    { original, parent, child, revision: request.revision, evidence: request.evidence }];
}

// Keep a verified resolution until both inputs enter main. If either side
// changes, the previous proof is unusable for that version.
export function verifiedPairs(pairs, tasks, base, git, ancestor, verifyReceipt) {
  const byBranch = new Map();
  for (const pair of pairs) {
    const { parent, child, original, revision } = pair;
    const parents = git('show', '-s', '--format=%P', revision);
    if (!match(child.dependsOn, original) || parent.branch !== original.branch || parent.revision === original.revision ||
        parent.dependsOn || original.dependsOn || child.branch === parent.branch ||
        ![parent.revision + ' ' + child.revision, child.revision + ' ' + parent.revision].includes(parents) ||
        git('merge-base', '--all', parent.revision, child.revision) !== original.revision)
      throw Error('已验证组合与原始依赖不符');
    for (const side of sides(pair)) {
      const task = tasks.find(t => t.branch === side.branch);
      if (byBranch.has(side.branch) || (task ? !match(task, side) : !ancestor(side.revision, base)) ||
          git('rev-list', '--merges', '--max-count=1', original.revision + '..' + side.revision))
        throw Error('组合版本发生变化，需重新验证完整组合');
      if (task) byBranch.set(side.branch, pair);
    }
    for (const entry of [original, parent, child, pair]) {
      if (!entry.evidence?.assessments?.length || !ancestor(entry.evidence.base, base))
        throw Error('组合发布需要全部源码与组合的完整开发回执');
      verifyReceipt(entry.evidence, entry.revision);
    }
  }
  return byBranch;
}
