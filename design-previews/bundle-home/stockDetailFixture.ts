import type { StoreFinishedProduct } from '../../src/services/storeFinishedStock';
import type { StockProduct } from './fixtures';

type Sample = { category: string; material?: string; specs?: [string, string]; detail?: string };

const samples: Record<string, Sample> = {
  '812003': { category: '餐桌', material: '岩板', specs: ['1.4 米', '1.6 米'] },
  '812041': { category: '餐桌', material: '岩板', specs: ['1.6 米', '1.8 米'], detail: '云白色岩板桌面，提供 1.6 米和 1.8 米两种规格。' },
  '812019': { category: '餐椅' },
  '720016': { category: '桌腿', material: '金属' },
  '720041': { category: '桌腿', material: '金属' },
  '720042': { category: '餐垫', material: '亚麻', specs: ['小号', '大号'], detail: '亚麻编织隔热餐垫，有小号和大号可选。' },
  '720043': { category: '椅脚套', material: '硅胶' },
  '720044': { category: '防滑垫' },
  '720045': { category: '护角' },
  '720046': { category: '安装配件' },
  '720028': { category: '脚垫', material: '羊毛毡' },
  '810032': { category: '拉手', material: '黄铜' },
};

export function stockDetailFixture(product: StockProduct): StoreFinishedProduct | null {
  if (product.sourceStatus === '彻底删除') return null;
  const sample = samples[product.id];
  const id = Number(product.id);
  const status = { 仓库中: 'warehouse', 已上架: 'selling', 已售完: 'soldOut', 回收站: 'recycle' } as const;
  const effectiveStatus = status[product.sourceStatus];
  const prices = product.price ? [...new Set(product.price)] : [null];
  const skus = prices.map((salePrice, index) => ({
    skuId: id * 10 + index + 1,
    label: sample?.specs?.[index] ?? '默认规格',
    stock: effectiveStatus === 'soldOut' ? 0 : 12,
    costPrice: null, guidePrice: null, salePrice, priceMode: 'manual' as const, saleCoefficient: null,
  }));
  return {
    id, productId: id, name: product.name, merchantCode: '', status: effectiveStatus === 'soldOut' ? 'selling' : effectiveStatus,
    effectiveStatus, sourceUnavailable: false, storeCategoryId: null, storeCategoryName: '', categoryCoefficient: null,
    categoryName: sample?.category, storeLevelName: '合伙人', imageUrl: product.image,
    imageUrls: product.image ? [product.image] : [], detail: sample?.detail,
    attributes: sample?.material ? [{ attributeId: 1, attributeName: '材质', value: sample.material }] : [],
    specDimensions: [], skus, totalStock: skus.reduce((sum, sku) => sum + sku.stock, 0),
  };
}
