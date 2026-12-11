import type { CenterDetail, CenterSku, ProductType } from '@/services/storeSelectionCenter';
import type { StoreFinishedProduct } from '@/services/storeFinishedStock';
import { dimensionsWithRemovedSpecs, mergeRemovedSpecRows } from '@/pages/finished-stock/shared/inlineRemovedSpecs';
import type { Product } from './bundleModel';

export function bundleProductDetail(type: ProductType, product: Product, information: StoreFinishedProduct) {
  const ids = new Set(information.skus.map(({ skuId }) => skuId));
  const pending = (information.specChanges ?? []).filter(
    (task) => task.state === 'removed' && !task.handled && task.snapshot?.variant && !ids.has(task.skuId),
  );
  const history = new Map(pending.map((task) => [task.skuId, task.snapshot]));
  const active: CenterSku[] = information.skus.map((sku) => ({
    ...sku,
    displayMode: sku.displayMode ?? 'single',
    partnerPrice: information.storeCategoryId ? sku.salePrice : null,
  }));
  const removed: CenterSku[] = pending.map(({ skuId, snapshot }) => {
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

  const record: CenterDetail = {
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
      specDimensions: dimensionsWithRemovedSpecs(information.specDimensions ?? [], pending, true),
      skus: mergeRemovedSpecRows(active, removed, (sku) => sku.skuId, (sku) => history.get(sku.skuId)),
    },
  };
  return { record, pendingSpecIds: pending.map((task) => task.skuId) };
}
