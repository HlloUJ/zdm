export interface CatalogSpecTask {
  skuId: number;
  state: 'pricing' | 'removed';
  handled?: boolean;
  supplierRemoved?: boolean;
  operationsRemoved?: boolean;
  snapshot?: {
    deletedDraft?: boolean;
    skuPosition?: number;
    removalRevision?: number;
    removedAt?: number;
    variant?: {
      variantLabel: string;
      salesAttributes?: Record<string, string>;
      specGroupIds?: Record<string, string>;
      specImage?: import('./finishedProducts').SpecImage;
      displayMode?: 'single' | 'layered';
      material?: string;
      lengthValue?: string;
      color?: string;
      sizeValue?: string;
      stock?: number | null;
      allowOversell?: boolean;
      costPrice?: number | null;
      priceMode?: 'auto' | 'manual';
      salePrice?: number | null;
      saleCoefficient?: number | null;
    };
    peerSkuIds?: number[];
    firstGroupSkuIds?: number[];
    attributeNames?: Record<string, string>;
    dimensions?: { key: string; name: string; values: string[]; valuePosition?: number }[];
    guide?: { price?: number | null; priceCoefficient?: number | null; priceSource?: 'auto' | 'manual' };
    tiers?: {
      storeLevelId?: number;
      storeLevelName?: string;
      price?: number | null;
      priceCoefficient?: number | null;
      priceSource?: 'auto' | 'manual';
      sourceConfigurationId?: number;
    }[];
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
