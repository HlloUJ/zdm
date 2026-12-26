// The sheet opens the product editor only for missing costs. Model the list
// before a cost update and keep the editor's fresh GET and save fixtures intact.
export function beforeCostEntry<T extends { variants: readonly object[] }>(product: T) {
  return {
    ...product,
    variants: product.variants.map((variant, index) => index === 0 ? { ...variant, costPrice: undefined } : variant),
  };
}
