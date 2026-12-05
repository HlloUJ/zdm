import { describe, expect, it } from 'vitest';
import type { StoreFinishedLog } from '@/services/storeFinishedStock';
import { isStoreStatusOperation, parseStoreOperationLogChanges, toStoreOperationLogRow } from './storeOperationLog';

const log = (operationType: string): StoreFinishedLog => ({
  id: 1,
  productId: 2,
  productName: '成品现货',
  operationType,
  operationSummary: '状态变化',
  beforeStatus: 'warehouse',
  afterStatus: 'selling',
  operatorName: '操作人',
  operatedAt: '2026-09-29T10:00:00',
});

describe('store finished-stock operation log', () => {
  it('preserves the statuses recorded for a store shelf action', () => {
    const store = toStoreOperationLogRow(log('SHELF'));
    expect(store.beforeStatus).toBe('warehouse');
    expect(store.afterStatus).toBe('selling');
  });

  it('suppresses only store state comparisons and exposes off-shelf reasons', () => {
    for (const type of [
      'SHELF',
      'OFF_SHELF',
      'RESTORE',
      'RESTORE_WAREHOUSE',
      'RESTORE_RECYCLE',
      'DELETE_TO_RECYCLE',
      'PURGE',
      'PHYSICAL_DELETE',
      'SOLD_OUT',
      'STATUS_UPDATE',
    ]) {
      expect(isStoreStatusOperation(type)).toBe(true);
    }
    for (const type of ['SELECT', 'UPDATE', 'PRICE_UPDATE']) {
      expect(isStoreStatusOperation(type)).toBe(false);
    }
    const changeDetails = JSON.stringify({ 下架原因: '商品信息调整', 详细说明: '调整规格后重新上架' });
    const offShelf = toStoreOperationLogRow({ ...log('OFF_SHELF'), changeDetails });
    expect(offShelf.standardReason).toBe('商品信息调整');
    expect(offShelf.detailReason).toBe('调整规格后重新上架');
    expect(toStoreOperationLogRow({ ...log('PURGE'), changeDetails }).standardReason).toBeUndefined();
    expect(toStoreOperationLogRow({ ...log('OFF_SHELF'), changeDetails: '{' }).standardReason).toBeUndefined();
  });

  it('formats only status fields and tolerates invalid detail JSON', () => {
    const labels: Record<string, string> = { warehouse: '仓库中', selling: '已上架' };
    const label = (value?: string | null) => labels[value || ''] || '—';
    expect(
      parseStoreOperationLogChanges(
        JSON.stringify({ 状态: { before: 'warehouse', after: 'selling' }, 备注: '已更新' }),
        label,
      ),
    ).toEqual({ 状态: { before: '仓库中', after: '已上架' }, 备注: { before: null, after: '已更新' } });
    expect(parseStoreOperationLogChanges('{', label)).toEqual({});
  });
});

it('renders recorded SKU edit fields as sales snapshots without consulting current products', () => {
  const changes = parseStoreOperationLogChanges(
    JSON.stringify({
      'SKU 790': {
        before: { 售价系数: 0.01, 商品售价: 30, 售价模式: '手工价格' },
        after: { 售价系数: 8, 商品售价: 16000, 售价模式: '跟随配置' },
      },
    }),
    (value) => value || '',
  );
  expect(changes['SKU 790']).toBeUndefined();
  expect(changes['销售规格']).toEqual({
    before: [{ skuId: 790, variantLabel: 'SKU 790', saleCoefficient: 0.01, salePrice: 30, priceMode: 'manual' }],
    after: [{ skuId: 790, variantLabel: 'SKU 790', saleCoefficient: 8, salePrice: 16000, priceMode: 'auto' }],
  });
});

it('shows the reason for a store off-shelf action recorded by the system', () => {
  const row = toStoreOperationLogRow({
    ...log('OFF_SHELF'),
    beforeStatus: 'selling',
    afterStatus: 'warehouse',
    changeDetails: JSON.stringify({ 下架原因: { before: null, after: '供应链修改销售规格，商品售价待补齐' } }),
  });
  expect(row.beforeStatus).toBe('selling');
  expect(row.afterStatus).toBe('warehouse');
  expect(row.standardReason).toBe('供应链修改销售规格，商品售价待补齐');
});
