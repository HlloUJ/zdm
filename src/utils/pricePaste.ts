// Remove horizontal spaces only. Tabs and newlines can separate spreadsheet cells.
export const removePriceSpaces = (text: string) => text.replace(/\p{Zs}/gu, '');

function rule(allowed: (value: number) => boolean) {
  return {
    normalize: removePriceSpaces,
    validate: (text: string) => /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text) && allowed(Number(text)),
  };
}

export const pricePaste = {
  amount: rule(value => value < 1e10),
  positiveAmount: rule(value => value > 0 && value < 1e10),
  rate: rule(value => value < 1000),
  positiveRate: rule(value => value > 0 && value < 1000),
  guideSetting: rule(value => value >= 1 && value < 1000),
};
