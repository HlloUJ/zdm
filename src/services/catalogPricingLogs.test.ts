import { describe, expect, it } from 'vitest';
import { hasMenuPermission, hasPermission } from './adminPermissions';
import type { LoginUser } from './auth';
import { logMinute, logRate, pricingModules, yuan } from './catalogPricingLogs';
import {
  collectFunctionCatalogRows, filterFunctionCatalogByPermissions, fullFunctionCatalog,
  getFunctionCatalogPermissionValues, normalizeTerminalPermissions, terminalFunctionTrees,
} from './functionCatalog';

describe('定价日志', () => {
  it('保留零价、历史系数精度与未知值，按东八区显示到分钟', () => {
    expect(logMinute('2026-12-25T16:01:59')).toBe('2026-12-26 00:01');
    expect(yuan(0)).toBe('0.00');
    expect(yuan(null)).toBe('未记录');
    expect(logRate(3)).toBe('3.00');
    expect(logRate(1.3525)).toBe('1.3525');
    expect(logRate(null)).toBe('未记录');
  });

  for (const [index, {title,prefix}] of Object.values(pricingModules).entries()) {
    it(title + '在供应链端保留独立的页级日志权限', () => {
      const permission = prefix + '.operation-log.view';
      const expected = [{ label:'操作日志', value:permission }];
      const directory = fullFunctionCatalog.find(m => m.value === 'supply-chain.product-pricing')!;
      const terminal = terminalFunctionTrees['supply-chain'].find(m => m.value === directory.value)!;
      for (const module of [directory,terminal]) {
        const page = module.menus[index].pages[0];
        expect(page.value).toBe(prefix);
        expect(page.actions).toEqual(expected);
        expect(page.tabs.map(t => t.label)).toEqual(['全部','待定价','已定价']);
        for (const tab of page.tabs) {
          expect(tab.actions.map(a => a.label)).toEqual(index === 2 ? ['查看','批量定价','定价'] : ['查看','定价']);
        }
        expect(collectFunctionCatalogRows(module).filter(r => r.pageLabel === title + '页' && r.tabLabels.includes('页面全局'))
          .map(r => r.actions)).toEqual([expected]);
      }
      const grants = [prefix + '.all.view', permission];
      expect(normalizeTerminalPermissions('supply-chain',grants).sort()).toEqual([...grants].sort());
      expect(getFunctionCatalogPermissionValues(filterFunctionCatalogByPermissions([terminal],grants)).sort())
        .toEqual([...grants].sort());
      expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.store)).not.toContain(permission);
      const user = {clientCode:'supply-chain',roles:[],permissions:[permission]} as unknown as LoginUser;
      expect(hasMenuPermission(user,prefix)).toBe(false);
      expect(hasMenuPermission({...user,permissions:grants},prefix)).toBe(true);
      expect(hasPermission({...user,permissions:[prefix + '.all.view',prefix + '.all.price']},permission)).toBe(false);
    });
  }
});
