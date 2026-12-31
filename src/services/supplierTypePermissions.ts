const prefix = 'supply-chain.supplier-supply-type-management';
const permission = `${prefix}.manage`;
const legacyActions = ['create', 'edit', 'toggle-status', 'delete'].map((action) => `${prefix}.${action}`);

export const supplyTypeModule = {
  prefix,
  permission,
  normalize(permissions: string[]) {
    // 旧操作权限隐含查看。只有原本能执行全部操作的授权才能折算为管理权限。
    const remaining = permissions.filter((value) => !value.startsWith(`${prefix}.`));
    if (permissions.includes(permission) || legacyActions.every((value) => permissions.includes(value))) {
      remaining.push(permission);
    }
    return remaining;
  },
};
