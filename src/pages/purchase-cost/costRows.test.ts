import { describe, expect, it } from 'vitest';
import { adminMenuEntries, getFirstAccessiblePath, hasMenuPermission, hasPermission } from '@/services/adminPermissions';
import { normalizeTerminalPermissions, terminalFunctionTrees, getFunctionCatalogPermissionValues } from '@/services/functionCatalog';
import type { CostEdit, CostPage } from '@/services/purchaseCosts';
import { toRows, writeCost } from './costRows';

const page: CostPage = {
  page: 1, total: 2, missing: 1, photos: { 12: '/api/open/media/first' },
  records: [41, 42].map(id => ({
    id, productId: 12, name: '餐桌', label: '尺寸' + id, serialNo: null,
    lengthMm: null, widthMm: null, thicknessMm: null, costPrice: id === 41 ? null : 0,
    revision: 4, modifiedBy: null, modifiedAt: null,
  })),
};

describe('采购管理 / 成本价管理', () => {
  it('uses one product cover, distinguishes zero, and keeps the original version in a paged draft', () => {
    const drafts = new Map<number, CostEdit>();
    const rows = toRows(page, false, drafts);
    expect(rows.map(x => x.photo)).toEqual(['/api/open/media/first','/api/open/media/first']);
    expect(rows.map(x => x.value)).toEqual(['','0.00']);
    writeCost(rows[0], '39.00', drafts);
    const concurrent = { ...page, records: [{ ...page.records[0], revision: 5, costPrice: 12 }] };
    const reloaded = toRows(concurrent, false, drafts)[0];
    expect(reloaded).toMatchObject({ saved: '', value: '39.00', revision: 4 });
    expect([...drafts.values()]).toEqual([{ id: 41, productId: 12, previous: null, revision: 4, costPrice: 39 }]);
    writeCost(reloaded, '', drafts);
    expect(drafts.size).toBe(0);
    writeCost(rows[1], '8.00', drafts);
    expect(drafts.get(42)?.previous).toBe(0);
    writeCost(rows[1], '0.00', drafts);
    expect(drafts.size).toBe(0);
  });

  it('shows the slab number, dimensions, and the actual product cover only', () => {
    const slab = { ...page.records[0], productId: 41, serialNo: 'A-09',
      lengthMm: 3200, widthMm: 1800, thicknessMm: 18, scanImageUrl: 'not-the-cover' };
    const item = toRows({ ...page, records: [slab] }, true, new Map())[0];
    expect(item).toMatchObject({ code: 'A-09', spec: '3200 × 1800 × 18 mm', photo: undefined });
  });

  it('grants each real menu its own view and save, without the ability to set selling prices', () => {
    const labels = ['成品现货成本价管理', '配件成本价管理', '大板成本价管理'];
    const keys = ['finished-stock-cost', 'accessory-cost', 'slab-cost'];
    const module = terminalFunctionTrees['supply-chain'].find(m => m.value === 'supply-chain.purchasing')!;
    expect(module.label).toBe('采购管理');
    expect(module.menus.map(m => m.label)).toEqual(['成本价管理']);
    expect(module.menus[0].pages.map(p => p.thirdMenuLabel)).toEqual(labels);
    const menu = adminMenuEntries.find(e => 'value' in e && e.value === 'purchasing');
    expect(menu).toMatchObject({ label: '采购管理', children: [{ label: '成本价管理',
      children: keys.map((key,i) => ({ label: labels[i], path: '/supply-chain/' + key, permissionPrefix: 'supply-chain.' + key })),
    }] });
    keys.forEach((key, i) => {
      const prefix = 'supply-chain.' + key;
      const permissions = [prefix + '.view',prefix + '.save'];
      const logs = prefix + '.operation-log.view';
      expect(module.menus[0].pages[i]).toMatchObject({ label: labels[i] + '页', value: prefix, tabs: [],
        actions: [{ label: '查看', value: permissions[0] }, { label: '保存', value: permissions[1] },
          { label: '操作日志', value: logs }] });
      expect(normalizeTerminalPermissions('supply-chain', [logs]).sort()).toEqual([permissions[0], logs].sort());
      expect(normalizeTerminalPermissions('supply-chain', [permissions[1]])).toEqual(permissions);
      for (const other of ['store', 'supplier'] as const)
        expect(getFunctionCatalogPermissionValues(terminalFunctionTrees[other])).not.toContain(permissions[0]);
      const buyer = { clientCode: 'supply-chain' as const, id: 1, name: '采购甲', phone: '', roles: [], permissions };
      expect(hasPermission(buyer, logs)).toBe(false);
      expect(hasMenuPermission({ ...buyer, permissions: [logs] }, prefix)).toBe(false);
      expect(hasPermission({ ...buyer, permissions: [permissions[0], logs] }, permissions[1])).toBe(false);
      expect(getFirstAccessiblePath(buyer)).toBe('/supply-chain/' + key);
      expect(hasMenuPermission({ ...buyer, permissions: [permissions[1]] }, prefix)).toBe(false);
      expect(hasMenuPermission({ ...buyer, clientCode: 'admin', permissions: ['all'] }, prefix)).toBe(false);
      expect(hasPermission(buyer, prefix.replace('-cost','-pricing') + '.all.price')).toBe(false);
    });
  });
});
