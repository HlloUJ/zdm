export interface CatalogSpecTask {
  skuId: number;
  state: 'pricing' | 'removed';
  snapshot?: {
    variant: {
      variantLabel: string;
      salesAttributes?: Record<string, string>;
      costPrice?: number | null;
      salePrice?: number | null;
      saleCoefficient?: number | null;
    };
    attributeNames?: Record<string, string>;
    guide?: { price?: number | null; priceCoefficient?: number | null };
    tiers?: { storeLevelName?: string; price?: number | null; priceCoefficient?: number | null }[];
  };
}

export interface CatalogSpecHistory {
  firstShelved?: boolean;
  specRevision?: number;
  operationsSpecRevision?: number;
  specChanges?: CatalogSpecTask[];
}
