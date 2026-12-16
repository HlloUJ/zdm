import { describe, expect, it } from 'vitest';
import { priceTierEvent } from './priceTierEvent';

const empty = { storeLevelId: 4, storeLevelName: '历史店名', priceCoefficient: null, price: null, priceSource: 'auto' };
const manual = { ...empty, priceCoefficient: 0, price: 0, priceSource: 'manual' };
const variants = [{ skuId: 9 }, { skuId: 20 }];
const specs = { before: variants, after: variants };
const tiers = [{ ...empty, skuId: 9 }, { ...manual, skuId: 20 }];
const log = (details: unknown, operationSummary = '修改价格') => ({
  operationType: 'PRICE_UPDATE', operationSource: 'MANUAL', operationSummary, changeDetails: JSON.stringify(details),
});

describe('operations tier log snapshots', () => {
  it('uses the saved level name on historical additions and removals, including empty levels', () => {
    expect(priceTierEvent(log({ 价格层级: { before: [], after: [empty] } }, '新增价格层级')))
      .toEqual({ added: true, id: 4, summary: '新增价格层级「历史店名」' });
    expect(priceTierEvent(log({ 价格层级: { before: [empty], after: [] } }, '移除价格层级')))
      .toEqual({ added: false, id: 4, summary: '移除价格层级「历史店名」' });
    expect(priceTierEvent(log({ 销售规格: specs, 层级价格: { before: tiers, after: [] } }))?.added).toBe(false);
  });

  it('retains other levels in a mixed manual and empty removal without modifying history', () => {
    const other = tiers.map((row) => ({ ...row, storeLevelId: 7, storeLevelName: '保留' }));
    const entry = log({ 销售规格: specs, 层级价格: { before: [...tiers, ...other], after: other } }, '移除价格层级「历史店名」');
    const original = entry.changeDetails;
    expect(priceTierEvent(entry)).toEqual({ added: false, id: 4, summary: '移除价格层级「历史店名」' });
    expect(entry.changeDetails).toBe(original);
  });

  it('accepts a stored sales field order as context but not a mixed reorder', () => {
    const before = { sales: ['attribute_2', 'attribute_1'] };
    const details = { 销售规格: specs, 层级价格: { before: tiers, after: [] } };
    expect(priceTierEvent(log({ ...details, 字段顺序: { before, after: before } }))?.id).toBe(4);
    expect(priceTierEvent(log({ ...details, 字段顺序: { before, after: { sales: [...before.sales].reverse() } } })))
      .toBeUndefined();
  });

  it('leaves coefficient changes, mixed edits, SKU deletions and incomplete history alone', () => {
    const changes = { 销售规格: specs, 层级价格: { before: [], after: tiers } };
    for (const entry of [
      log({ 价格层级: { before: [empty], after: [manual] } }),
      log({ 销售规格: specs, 层级价格: { before: tiers, after: tiers.map((row) => ({ ...row, priceCoefficient: 2 })) } }),
      log({ ...changes, 商品名称: { before: '旧', after: '新' } }),
      log({ ...changes, 销售规格: { before: variants, after: [variants[0]] } }),
      log({ 销售规格: specs, 层级价格: { before: tiers.slice(0, 1), after: [] } }),
      log({ 价格层级: { before: [{ storeLevelId: 4, storeLevelName: '信息不全' }], after: [] } }, '移除价格层级'),
      { ...log(changes), operationSource: 'SUPPLY_CHAIN' },
      { ...log(changes), operationType: 'UPDATE' },
      { ...log(changes), changeDetails: '{' },
    ]) expect(priceTierEvent(entry)).toBeUndefined();
  });
});
