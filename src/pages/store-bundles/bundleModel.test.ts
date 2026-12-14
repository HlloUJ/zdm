import { describe, it, expect } from 'vitest';
import { money, total, unavailableHint, unavailableState, type Product } from './bundleModel';
import { defaultCatalogFilters, filterStoreProducts } from './editor/catalogFilters';
const make = (id: string, status: string, kind: Product['kind'] = '配件'): Product => ({
  id,
  kind,
  displayId: id.split(':')[1],
  sourceStatus: status,
  name: '测试' + id,
  price: ['0.00', '0.00'],
});
describe('套装价格与选品', () => {
  it('区分零元与缺价，按分计算大金额区间', () => {
    const p = make('service:1', '启用', '服务');
    expect(money(total([{ product: p, quantity: 1 }]))).toBe('¥0.00');
    expect(total([{ product: { ...p, price: null }, quantity: 1 }])).toBeNull();
    expect(
      money(total([{ product: { ...p, price: ['9999999999999999.77', '9999999999999999.99'] }, quantity: 2 }])),
    ).toBe('¥19,999,999,999,999,999.54～19,999,999,999,999,999.98');
  });
  it('已放入仓库的成员显示失效原因，普通仓库商品仍可在编辑中挑选', () => {
    const returned = make('accessory:1', '已放入仓库');
    const warehouse = make('accessory:2', '仓库中');
    expect(unavailableState(returned)).toBeTruthy();
    expect(unavailableHint(returned)).toBe('该商品已放入仓库');
    expect(unavailableState(warehouse)).toBeUndefined();
    expect(filterStoreProducts([returned, warehouse], defaultCatalogFilters())).toEqual([warehouse]);
  });

  it.each(['成品现货', '配件'] as const)('%s 重新选入仓库时仅成员显示失效，重新上架后恢复', (kind) => {
    const product = make(kind === '成品现货' ? 'finished:1' : 'accessory:1', '仓库中', kind);
    expect(unavailableState(product, 'member')).toBe('已放入仓库');
    expect(unavailableHint(product, 'member')).toBe('该商品已放入仓库');
    expect(unavailableHint(product, 'catalog')).toBeUndefined();
    expect(unavailableHint({ ...product, sourceStatus: '已上架' }, 'member')).toBeUndefined();
    expect(unavailableHint({ ...product, sourceStatus: '已售完' }, 'member')).toBeUndefined();
  });

  it('编辑时保留匹配的已选售完卡片，联想仍按草稿库存过滤', () => {
    const p = make('accessory:45', '已售完'),
      s = make('service:1', '启用', '服务');
    const options = [p, s, make('service:2', '停用', '服务')],
      f = defaultCatalogFilters();
    expect(filterStoreProducts(options, f)).toEqual([s]);
    expect(filterStoreProducts(options, f, new Set([p.id]))).toEqual([p, s]);
    expect(filterStoreProducts(options, { ...f, inStockOnly: false, keyword: '5' })).toEqual([p]);
    expect(filterStoreProducts(options, { ...f, kind: '服务' }, new Set([p.id]))).toEqual([s]);
  });
});
