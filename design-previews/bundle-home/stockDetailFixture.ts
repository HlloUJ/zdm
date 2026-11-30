import type { CenterDetail } from '../../src/services/storeSelectionCenter';
import type { StockProduct } from './fixtures';
import diningTable from './assets/dining-table.jpg';
import diningChair from './assets/dining-chair.jpg';
import tableEdge from './assets/table-edge.jpg';

type Sample = { category: string; material?: string; specs?: [string, string]; images?: string[]; detail?: string };

const samples: Record<string, Sample> = {
  '812003': { category: '餐桌', material: '岩板', specs: ['1.4 米', '1.6 米'], images: [diningTable] },
  '812041': {
    category: '餐桌', material: '岩板', specs: ['1.6 米', '1.8 米'], images: [diningTable, tableEdge],
    detail: '<p>云白色岩板桌面，提供 1.6 米和 1.8 米两种规格。</p><p><img src="' + tableEdge + '" alt="岩板桌沿细节"></p>',
  },
  '812019': { category: '餐椅', images: [diningChair] },
  '812065': { category: '餐桌', material: '岩板', images: [diningTable] },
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

export function stockDetailFixture(product: StockProduct): CenterDetail | null {
  if (product.sourceStatus === '彻底删除') return null;
  const sample = samples[product.id];
  const images = sample?.images ?? (product.image ? [product.image] : []);
  const id = Number(product.id);
  const soldOut = product.sourceStatus === '已售完';
  const prices = product.price ? [...new Set(product.price)] : [null];
  const skus = prices.map((partnerPrice, index) => ({
    skuId: id * 10 + index + 1,
    label: sample?.specs?.[index] ?? '默认规格',
    stock: soldOut ? 0 : 12,
    partnerPrice,
    displayMode: 'single' as const,
  }));
  return {
    product: {
      id, name: product.name, type: product.kind === '成品现货' ? 'finished' : 'accessory',
      categoryId: null, sourceCreatedAt: '', imageUrl: images[0] ?? null,
      priceMin: product.price?.[0] ?? null, priceMax: product.price?.[1] ?? null,
      soldOut, addedToStore: true, inSelection: false, canAdd: false, reasons: [],
      selectionId: null, selectedByName: null, addedAt: null,
    },
    information: {
      name: product.name, categoryName: sample?.category ?? '',
      imageUrls: images, videoUrl: null, detail: sample?.detail ?? '',
      attributes: sample?.material ? [{ attributeId: 1, attributeName: '材质', value: sample.material }] : [],
      attributeNames: {}, specDimensions: [], skus, totalStock: skus.reduce((sum, sku) => sum + sku.stock, 0),
    },
  };
}
