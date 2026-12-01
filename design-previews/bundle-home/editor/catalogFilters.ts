import type { StoreCategoryRecord } from '../../../src/services/storeCategories';
import { categoryTree, type CategoryNode } from '../../../src/services/storeSelectionCenter';
import { isStockProduct, type Kind, type Product } from '../fixtures';

// 本店的门店分类管理样例。分类独立于平台选品目录和本轮已选商品。
type CategoryFixture = Pick<StoreCategoryRecord, 'id' | 'scope' | 'parentId' | 'name' | 'status'> & { deleted?: boolean };
const categoryRecords: CategoryFixture[] = [
  { id: 100, scope: 'finished', parentId: null, name: '家具', status: 'enabled' },
  { id: 110, scope: 'finished', parentId: 100, name: '餐厅家具', status: 'enabled' },
  { id: 111, scope: 'finished', parentId: 110, name: '餐桌', status: 'enabled' },
  { id: 112, scope: 'finished', parentId: 110, name: '餐椅', status: 'enabled' },
  { id: 113, scope: 'finished', parentId: 110, name: '餐边柜', status: 'disabled' },
  { id: 114, scope: 'finished', parentId: 110, name: '折叠餐台', status: 'disabled', deleted: true },
  { id: 200, scope: 'accessory', parentId: null, name: '家具配件', status: 'enabled' },
  { id: 210, scope: 'accessory', parentId: 200, name: '家具五金', status: 'enabled' },
  { id: 211, scope: 'accessory', parentId: 210, name: '桌腿', status: 'enabled' },
  { id: 212, scope: 'accessory', parentId: 210, name: '拉手', status: 'disabled' },
  { id: 213, scope: 'accessory', parentId: 210, name: '安装配件', status: 'enabled' },
  { id: 220, scope: 'accessory', parentId: 200, name: '桌椅防护', status: 'enabled' },
  { id: 221, scope: 'accessory', parentId: 220, name: '餐垫', status: 'enabled' },
  { id: 222, scope: 'accessory', parentId: 220, name: '椅脚套', status: 'enabled' },
  { id: 223, scope: 'accessory', parentId: 220, name: '防滑垫', status: 'enabled' },
  { id: 224, scope: 'accessory', parentId: 220, name: '护角', status: 'enabled' },
  { id: 225, scope: 'accessory', parentId: 220, name: '脚垫', status: 'enabled' },
];
const storeCategories = categoryRecords.filter(row => !row.deleted);
const categoryRows = storeCategories.map(row => ({ ...row, type: row.scope, parentId: row.parentId ?? null }));
export const storeCategoryTrees = {
  finished: categoryTree(categoryRows, 'finished'),
  accessory: categoryTree(categoryRows, 'accessory'),
};

export function storeCategoryName(product: Product): string | undefined {
  if (!isStockProduct(product)) return;
  const scope = product.kind === '成品现货' ? 'finished' : 'accessory';
  return storeCategories.find(row => row.scope === scope && row.id === product.storeCategoryId)?.name;
}

export function withStorePrice(product: Product): Product {
  return product.price && !storeCategoryName(product) ? { ...product, price: null } : product;
}

export interface CatalogFilters {
  keyword: string;
  productId?: string;
  category: CategoryNode | null;
  types: Kind[];
  inStockOnly: boolean;
}
export function defaultCatalogFilters(): CatalogFilters {
  return { keyword: '', category: null, types: [], inStockOnly: true };
}
function includesCategory(node: CategoryNode, id: number): boolean {
  return node.id === id || node.children.some(child => includesCategory(child, id));
}
function matchesAvailability(product: Product, inStockOnly: boolean) {
  if (product.kind === '服务') return product.sourceStatus === '启用';
  return product.sourceStatus === '仓库中' || product.sourceStatus === '已上架'
    || (!inStockOnly && product.sourceStatus === '已售完');
}
export function filterStoreProducts(products: Product[], filters: CatalogFilters, retainSoldOutIds?: ReadonlySet<string>) {
  const { category, productId, types, inStockOnly } = filters;
  const term = filters.keyword.trim().toLowerCase();
  return products.filter(product => {
    const requireStock = inStockOnly && !retainSoldOutIds?.has(product.id);
    if (!matchesAvailability(product, requireStock)) return false;
    if (types.length && !types.includes(product.kind)) return false;
    if (category && (!isStockProduct(product) || product.storeCategoryId == null
      || category.type !== (product.kind === '成品现货' ? 'finished' : 'accessory')
      || !includesCategory(category, product.storeCategoryId))) return false;
    return productId ? product.id === productId : product.name.toLowerCase().includes(term) || product.id.includes(term);
  });
}
