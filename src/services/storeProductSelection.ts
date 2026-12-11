export interface StoreProductSelection {
  productId: number;
  editVersion: string;
}

/** Preserve the version the user saw, even when another request refreshes the list. */
export function storeEditVersions(products: readonly StoreProductSelection[]): Record<number, string> {
  return Object.fromEntries(products.map(({ productId, editVersion }) => [productId, editVersion]));
}
