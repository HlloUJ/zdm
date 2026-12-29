import { describe, expect, it } from 'vitest';
import defaultProductImage from '@/pages/store-services/default-image.png';
import { catalogOrderLine, catalogPicture, quantityLocked, type Product } from './model';

describe('收银台规格图片', () => {
  const product: Product = {
    id: 'finished:1', displayId: '1', kind: '成品现货', name: '浴室柜', category: null,
    imageUrl: '/main', picture: { url: '/main' }, specs: [],
  };

  it('同名末层规格按各自的图片显示，缺图时使用商品主图', () => {
    const spec = { id: 'finished:1:1', values: ['选项1', '1.00', '属性1'], cents: 100, stock: 1, specImageUrl: '/first' };
    const peer = { ...spec, id: 'finished:1:2', values: ['选项2', '1.00', '属性1'], specImageUrl: '/second' };
    expect(catalogOrderLine(product, spec).picture).toEqual({ url: '/first' });
    expect(catalogOrderLine(product, peer).picture).toEqual({ url: '/second' });
    expect(catalogOrderLine(product, { ...peer, specImageUrl: null }).picture).toEqual(product.picture);
  });

  it('更新后重新按当前图片取值，不沿用旧图或改变服务占位图', () => {
    const source = { kind: '配件' as const, imageUrl: '/main', specImageUrl: '/new' };
    expect(catalogPicture(source)).toEqual({ url: '/new' });
    expect(catalogPicture({ ...source, specImageUrl: null })).toEqual({ url: '/main' });
    expect(catalogPicture({ kind: '配件' })).toEqual({ url: defaultProductImage });
    expect(catalogPicture({ kind: '服务' })).toEqual({ icon: 'install' });
  });
});

describe.each(['成品现货', '配件'] as const)('%s 收银台规格库存', (kind) => {
  const product: Product = {
    id: 'p', displayId: '1', kind, name: '样品', category: null, picture: { url: '/main' }, specs: [],
  };
  const spec = { id: 'p:1', values: ['标准'], cents: 100, stock: 0, allowOversell: false };

  it('零库存仅允许超卖的规格可选，仍需有效价格', () => {
    expect(() => catalogOrderLine(product, spec)).toThrow('该规格已不可售');
    const allowed = { ...spec, allowOversell: true };
    expect(() => catalogOrderLine(product, { ...allowed, cents: null })).toThrow('该规格已不可售');
    const line = catalogOrderLine(product, allowed);
    expect(line).toMatchObject({ quantity: 1, stock: 0, allowOversell: true });
    expect(quantityLocked(line)).toBe(false);
  });

  it.each([true, false])('允许超卖为 %s 时将可售数和输入上限分开', allowOversell => {
    const line = catalogOrderLine(product, { ...spec, stock: 3, allowOversell });
    expect(line.stock).toBe(3);
    expect(line.quantityLimit).toBe(allowOversell ? 2_147_483_647 : 3);
    expect(quantityLocked(line)).toBe(false);
    line.quantity = 3;
    expect(quantityLocked(line)).toBe(!allowOversell);
    line.quantity = 4;
    expect(quantityLocked(line)).toBe(false);
  });
});
