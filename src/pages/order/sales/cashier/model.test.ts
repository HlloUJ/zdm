import { describe, expect, it } from 'vitest';
import defaultProductImage from '@/pages/store-services/default-image.png';
import { catalogOrderLine, catalogPicture, type Product } from './model';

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
