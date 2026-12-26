import { describe, expect, it } from 'vitest';
import {
  productOperationSummary,
  productOperationSourceLabel,
  productLogFilterOptions,
  productOperationTypeLabel,
  productOperationTypeOptions,
} from './productOperationLog';

describe('shared product operation vocabulary', () => {
  it('uses one label and summary for the same action across product types', () => {
    expect(productOperationTypeLabel('OFF_SHELF')).toBe('下架');
    expect(productOperationSummary({ operationType: 'OFF_SHELF', operationSummary: '下架大板' })).toBe('下架大板');
    expect(productOperationSummary({ operationType: 'OFF_SHELF', operationSummary: '下架商品' })).toBe('下架商品');
    expect(productOperationSummary({ operationType: 'PRICE_UPDATE', operationSummary: '修改本店指导价' })).toBe(
      '修改本店指导价',
    );
    expect(productOperationTypeLabel('PRICE_UPDATE')).toBe('编辑商品');
    expect(productOperationTypeLabel('SOLD_OUT')).toBe('售完');
  });

  it.each([
    ['SOURCE_SHELF', '供应链已上架该商品，首次进入运营仓库'],
    ['REENTRY', '供应链已上架该商品，重新进入运营仓库'],
    ['SOURCE_SYNC', '历史自动入仓摘要'],
  ])('shows a uniform receipt type while preserving the %s summary', (operationType, operationSummary) => {
    expect(productOperationTypeLabel(operationType)).toBe('供应链上架');
    expect(productOperationSummary({ operationType, operationSummary })).toBe(operationSummary);
  });

  it('offers one restore filter while retaining historical restore codes', () => {
    expect(productOperationTypeOptions(['RESTORE', 'RESTORE_WAREHOUSE', 'RESTORE_RECYCLE'])).toEqual([
      { value: 'RESTORE', label: '放回仓库' },
    ]);
  });

  it('groups historical manual price changes under product edits', () => {
    expect(productOperationTypeOptions(['UPDATE', 'PRICE_UPDATE'])).toEqual([{ value: 'UPDATE', label: '编辑商品' }]);
  });
});

it('keeps the actual supply-chain edit summary', () => {
  expect(productOperationSummary({ operationType: 'UPDATE', operationSummary: '该商品销售规格已被修改' })).toBe(
    '该商品销售规格已被修改',
  );
});

it('unifies legacy reentry labels and filters under source shelf', () => {
  const reason = '运营端删除失效记录后，根据已重新上架的供应链商品自动重新入仓';
  expect(productOperationTypeLabel('REENTRY')).toBe('供应链上架');
  expect(productLogFilterOptions('admin')).toContainEqual({ value: 'SOURCE_SHELF', label: '供应链上架' });
  expect(productLogFilterOptions('admin').some((item) => item.value === 'REENTRY')).toBe(false);
  expect(productLogFilterOptions('supply-chain').some((item) => item.value === 'REENTRY')).toBe(false);
  expect(productLogFilterOptions('store').some((item) => item.value === 'REENTRY')).toBe(false);
  expect(productOperationSummary({ operationType: 'REENTRY', operationSummary: reason })).toBe(
    reason,
  );
});

it('offers local actions and only the operations warehouse receipt as an inbound filter', () => {
  const crossClientOptions = (client: Parameters<typeof productLogFilterOptions>[0]) =>
    productLogFilterOptions(client).filter(({ value }) => /^(SOURCE_|OPERATIONS_|REENTRY$)/.test(value));
  expect(crossClientOptions('admin')).toEqual([{ value: 'SOURCE_SHELF', label: '供应链上架' }]);
  expect(crossClientOptions('store')).toEqual([]);
  expect(crossClientOptions('supply-chain')).toEqual([]);
  expect(productLogFilterOptions('store')).toContainEqual({ value: 'SELECT', label: '放入仓库' });
  expect(productLogFilterOptions('store')).toContainEqual({ value: 'SHELF', label: '上架' });
});

it.each(['supply-chain', 'admin', 'store'] as const)('omits sold out from the %s operation type filter', (client) => {
  const options = productLogFilterOptions(client).map(({ value }) => value);
  expect(options).not.toContain('SOLD_OUT');
});

it.each([
  ['MANUAL', 'admin', '运营管理平台'],
  ['MANUAL', 'supply-chain', '供应链协同系统'],
  ['MANUAL', null, '—'],
  ['MANUAL', 'unknown', '—'],
  ['SUPPLY_CHAIN', 'admin', '供应链协同系统'],
  ['SYSTEM', 'admin', '系统任务'],
  ['EXTERNAL_API', 'supply-chain', '外部接口'],
])('resolves source from the event %s and actual actor %s', (operationSource, operatorClientCode, label) => {
  expect(productOperationSourceLabel({ operationSource: operationSource!, operatorClientCode })).toBe(label);
});

it('includes supply publications alongside historical arrivals in the operations audit', () => {
  expect(productLogFilterOptions('admin').map(({ value }) => value)).toEqual([
    'CREATE', 'UPDATE', 'SHELF', 'OFF_SHELF', 'RESTORE', 'DELETE_TO_RECYCLE', 'PURGE', 'SOURCE_SHELF',
  ]);
});
