export interface CatalogSpecTask {
  skuId: number;
  state: 'pricing' | 'removed';
  handled?: boolean;
  supplierRemoved?: boolean;
  operationsRemoved?: boolean;
  snapshot?: {
    variant?: {
      variantLabel: string;
      salesAttributes?: Record<string, string>;
      displayMode?: 'single' | 'layered';
      material?: string;
      lengthValue?: string;
      color?: string;
      sizeValue?: string;
      stock?: number | null;
      costPrice?: number | null;
      salePrice?: number | null;
      saleCoefficient?: number | null;
    };
    attributeNames?: Record<string, string>;
    dimensions?: { key: string; name: string; values: string[] }[];
    guide?: { price?: number | null; priceCoefficient?: number | null };
    tiers?: { storeLevelId?: number; storeLevelName?: string; price?: number | null; priceCoefficient?: number | null }[];
  };
}

export interface CatalogSpecHistory {
  firstShelved?: boolean;
  specRevision?: number;
  operationsSpecRevision?: number;
  specChanges?: CatalogSpecTask[];
}

export function hasPendingCatalogSpecChanges(product: CatalogSpecHistory) {
  return product.specChanges?.some((task) => !task.handled) ?? false;
}
