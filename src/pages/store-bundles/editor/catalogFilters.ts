import type { CategoryNode } from '@/services/storeSelectionCenter';
import { isStockProduct, type Kind, type Product } from '../bundleModel';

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
  return node.id === id || node.children.some((child) => includesCategory(child, id));
}
function matchesAvailability(product: Product, inStockOnly: boolean) {
  if (product.kind === '服务') return product.sourceStatus === '启用';
  return (
    product.sourceStatus === '仓库中' ||
    product.sourceStatus === '已上架' ||
    (!inStockOnly && product.sourceStatus === '已售完')
  );
}
export function filterStoreProducts(
  products: Product[],
  filters: CatalogFilters,
  retainSoldOutIds?: ReadonlySet<string>,
) {
  const { category, productId, types, inStockOnly } = filters;
  const term = filters.keyword.trim().toLowerCase();
  return products.filter((product) => {
    const requireStock = inStockOnly && !retainSoldOutIds?.has(product.id);
    if (!matchesAvailability(product, requireStock)) return false;
    if (types.length && !types.includes(product.kind)) return false;
    if (
      category &&
      (!isStockProduct(product) ||
        product.storeCategoryId == null ||
        category.type !== (product.kind === '成品现货' ? 'finished' : 'accessory') ||
        !includesCategory(category, product.storeCategoryId))
    )
      return false;
    return productId
      ? product.id === productId
      : product.name.toLowerCase().includes(term) || product.displayId.includes(term);
  });
}
