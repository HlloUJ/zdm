// Explicit, offline, one-database cutover. Application startup never invokes this command.
import { spawnSync } from 'node:child_process';
import { closeSync, fstatSync, fsyncSync, openSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function resetSql(database) {
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw Error('数据库名称无效');
  return "SET @reset_store_product_database='" + database + "';\n"
    + readFileSync(new URL('../backend/audit/reset-store-product-data.sql', import.meta.url), 'utf8');
}

function docker(args, options = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr?.trim() || 'Docker 或数据库命令失败');
  return result.stdout?.trim();
}

export function resetStoreProductData(project, database, backup) {
  const sql = resetSql(database);
  if (!/^[a-z0-9_-]+$/.test(project) || !backup) throw Error('需要明确指定 Compose 项目、数据库和新的备份文件');
  const containers = (service) => docker(['ps','-q','--filter','label=com.docker.compose.project=' + project,
    '--filter','label=com.docker.compose.service=' + service]);
  if (containers('backend')) throw Error('后端仍在运行，请先停写');
  const mysql = containers('mysql');
  if (!/^[a-f0-9]{12,64}$/.test(mysql)) throw Error('未找到唯一运行中的目标 MySQL 容器');
  const fd = openSync(backup, 'wx', 0o600);
  try {
    docker(['exec',mysql,'sh','-ec',
      'test "$MYSQL_DATABASE" = "$1"; export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysqldump --single-transaction --no-tablespaces --set-gtid-purged=OFF --hex-blob -u "$MYSQL_USER" "$MYSQL_DATABASE"',
      'cutover',database], { stdio: ['ignore',fd,'pipe'] });
    fsyncSync(fd);
    if (!fstatSync(fd).size) throw Error('备份文件为空');
  } finally { closeSync(fd); }
  if (containers('backend') || containers('mysql') !== mysql) throw Error('备份后目标容器或停写状态已变化');
  docker(['exec','-i',mysql,'sh','-ec',
    'test "$MYSQL_DATABASE" = "$1"; export MYSQL_PWD="$MYSQL_PASSWORD"; exec mysql -u "$MYSQL_USER" "$MYSQL_DATABASE"',
    'cutover',database], { input: sql });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [mode, project, database, backup, ...extra] = process.argv.slice(2);
  if (mode !== '--reset' || !project || !database || !backup || extra.length)
    throw Error('用法：node dev/reset-store-product-data.mjs --reset <Compose项目> <数据库> <新备份文件>');
  resetStoreProductData(project, database, backup);
}
