import type { CenterDetail, CenterSku, ProductType } from '@/services/storeSelectionCenter';
import type { StoreFinishedProduct, StoreSkuPrice } from '@/services/storeFinishedStock';
import { orderLayeredRows } from '@/pages/finished-stock/management/layeredSpecs';
import { dimensionsWithRemovedSpecs, mergeRemovedSpecRows } from '@/pages/finished-stock/shared/inlineRemovedSpecs';
import type { Product } from './bundleModel';

type DetailSku = CenterSku & Pick<StoreSkuPrice, 'specGroupIds'>;

export function bundleProductDetail(type: ProductType, product: Product, information: StoreFinishedProduct): CenterDetail {
  const ids = new Set(information.skus.map(({ skuId }) => skuId));
  const pending = (information.specChanges ?? []).filter(
    (task) => task.state === 'removed' && !task.handled && task.snapshot?.variant && !ids.has(task.skuId),
  );
  const history = new Map(pending.map((task) => [task.skuId, task.snapshot]));
  const active: DetailSku[] = information.skus.map((sku) => ({
    ...sku,
    displayMode: sku.displayMode ?? 'single',
    partnerPrice: information.storeCategoryId ? sku.salePrice : null,
  }));
  const removed: DetailSku[] = pending.map(({ skuId, snapshot }) => {
    const variant = snapshot!.variant!;
    return {
      ...variant,
      skuId,
      label: variant.variantLabel,
      displayMode: variant.displayMode ?? (snapshot!.dimensions?.length ? 'layered' : 'single'),
      stock: variant.stock ?? null,
      partnerPrice: information.storeCategoryId ? variant.salePrice ?? null : null,
    };
  });

  const dimensions = dimensionsWithRemovedSpecs(information.specDimensions ?? [], pending, true);
  const skus = mergeRemovedSpecRows(active, removed, (sku) => sku.skuId, (sku) => history.get(sku.skuId));
  const mode = active[0]?.displayMode ?? skus[0]?.displayMode;
  const orderedSkus = mode === 'layered' && dimensions.length
    ? orderLayeredRows(skus.map((sku) => ({
        ...sku.salesAttributes,
        material: sku.material ?? sku.salesAttributes?.material,
        length: sku.lengthValue ?? sku.salesAttributes?.length,
        color: sku.color ?? sku.salesAttributes?.color,
        size: sku.sizeValue ?? sku.salesAttributes?.size,
        specGroupIds: sku.specGroupIds,
        sku,
      })), dimensions).map(({ sku }) => sku)
    : skus;

  return {
    product: {
      type,
      id: information.productId,
      name: product.name,
      categoryId: information.categoryId ?? null,
      sourceCreatedAt: information.createdAt ?? '',
      imageUrl: product.image ?? null,
      priceMin: product.price ? Number(product.price[0]) : null,
      priceMax: product.price ? Number(product.price[1]) : null,
      soldOut: product.sourceStatus === '已售完',
      addedToStore: true,
      inSelection: false,
      selectedByName: null,
      canAdd: false,
      reasons: [],
      selectionId: null,
      addedAt: null,
    },
    information: {
      ...information,
      categoryName: information.storeCategoryName || '未设置门店分类',
      videoUrl: information.videoUrl ?? null,
      detail: information.detail ?? '',
      attributeNames: {
        ...Object.assign({}, ...pending.map((task) => task.snapshot?.attributeNames)),
        ...information.attributeNames,
      },
      specDimensions: dimensions,
      skus: orderedSkus,
    },
  };
}
