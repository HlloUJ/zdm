import { supplyRate } from '@/utils/supplyPrice';
import { guideAmount } from '@/utils/guidePrice';
import { guideFields, guideRate } from './finishedStockGuidePrice';
import type { Ref } from 'vue';
import { isValidSpecPriceNumber } from '../management/priceValidation';
import type { BatchFillForm, DecimalField, SpecRow } from './finishedStockPageModel';

interface PriceLevel {
  id: number;
  configurationId?: number;
  priceCoefficient?: number;
}

interface BatchMarkupPrice {
  coefficient: string;
  price: string;
}

export const useFinishedStockPriceEditor = (
  getPriceLevels: () => PriceLevel[],
  batchFillForm: BatchFillForm,
  batchMarkupPrices: Ref<Record<number, BatchMarkupPrice>>,
  getGuideCoefficient: () => number | null | undefined = () => undefined,
) => {
  const decimalNumber = (value: string) => {
    if (!isValidSpecPriceNumber(value)) return null;
    const numberValue = Number(value);
    return Number.isFinite(numberValue) ? numberValue : null;
  };
  const syncSpecPriceByCoefficient = (row: SpecRow, coefficientField: DecimalField, priceField: DecimalField) => {
    const cost = decimalNumber(row.cost);
    const coefficient = decimalNumber(row[coefficientField]);
    if (cost === null || coefficient === null) return;
    row[priceField] = (priceField === 'guide' ? guideAmount(cost, guideRate(row)) : cost * coefficient).toFixed(2);
  };
  const syncSpecCoefficientByPrice = (row: SpecRow, priceField: DecimalField, coefficientField: DecimalField) => {
    const cost = decimalNumber(row.cost);
    const price = decimalNumber(row[priceField]);
    if (cost === null || cost === 0 || price === null) return;
    row[coefficientField] = supplyRate(price, cost);
  };
  const syncAllSpecPricesByCost = (row: SpecRow) => {
    syncSpecPriceByCoefficient(row, 'guideCoefficient', 'guide');
    getPriceLevels().forEach((configuration) => {
      const editor = row.markupPrices[configuration.id];
      const cost = decimalNumber(row.cost);
      const coefficient = decimalNumber(editor?.coefficient);
      if (editor && cost !== null && coefficient !== null) editor.price = guideAmount(cost, editor.exactCoefficient ?? coefficient).toFixed(2);
    });
  };
  const handleSpecCostChange = (row: SpecRow, value: unknown) => {
    row.cost = String(value ?? '');
    if (!row.cost.trim()) {
      row.guide = '';
      Object.values(row.markupPrices).forEach((editor) => {
        editor.price = '';
      });
      return;
    }
    if (!isValidSpecPriceNumber(row.cost)) return;
    // A cost change follows the current settings, falling back to the saved rate where unconfigured.
    const guide = getGuideCoefficient();
    if (guide != null) {
      Object.assign(row, guideFields(guide));
      row.guidePriceSource = 'auto';
    }
    for (const level of getPriceLevels()) {
      if (level.configurationId && level.priceCoefficient != null) restoreSpecAutoPrice(row, level.id);
    }
    syncAllSpecPricesByCost(row);
  };
  const handleSpecCoefficientChange = (
    row: SpecRow,
    coefficientField: DecimalField,
    priceField: DecimalField,
    value: unknown,
  ) => {
    if (coefficientField === 'guideCoefficient') row.exactGuideCoefficient = undefined;
    row[coefficientField] = String(value ?? '');
    if (!isValidSpecPriceNumber(row[coefficientField])) return;
    syncSpecPriceByCoefficient(row, coefficientField, priceField);
  };
  const handleSpecPriceChange = (
    row: SpecRow,
    priceField: DecimalField,
    coefficientField: DecimalField,
    value: unknown,
  ) => {
    row[priceField] = String(value ?? '');
    if (!isValidSpecPriceNumber(row[priceField])) return;
    syncSpecCoefficientByPrice(row, priceField, coefficientField);
  };
  const markGuidePriceManual = (row: SpecRow) => {
    if (isValidSpecPriceNumber(row.guideCoefficient) && isValidSpecPriceNumber(row.guide)) {
      row.guidePriceSource = 'manual';
      row.exactGuideCoefficient = undefined;
    }
  };
  const toggleGuidePriceSource = (row: SpecRow) => {
    if (row.guidePriceSource === 'auto') {
      row.guidePriceSource = 'manual';
      return;
    }
    const coefficient = getGuideCoefficient();
    if (coefficient == null) return;
    Object.assign(row, guideFields(coefficient));
    row.guidePriceSource = 'auto';
    if (isValidSpecPriceNumber(row.cost)) row.guide = guideAmount(Number(row.cost), coefficient).toFixed(2);
  };
  const toggleSpecPriceSource = (row: SpecRow, levelId: number) => {
    const editor = row.markupPrices[levelId];
    if (editor.priceSource === 'auto') {
      editor.priceSource = 'manual';
      editor.sourceConfigurationId = undefined;
    } else restoreSpecAutoPrice(row, levelId);
  };
  const restoreSpecAutoPrice = (row: SpecRow, levelId: number) => {
    const configuration = getPriceLevels().find((level) => level.id === levelId);
    if (!configuration?.configurationId || configuration.priceCoefficient == null) return;
    const editor = row.markupPrices[levelId];
    editor.coefficient = String(Number(configuration.priceCoefficient.toFixed(2)));
    editor.exactCoefficient = configuration.priceCoefficient;
    editor.priceSource = 'auto';
    editor.sourceConfigurationId = configuration.configurationId;
    if (isValidSpecPriceNumber(row.cost)) editor.price = guideAmount(Number(row.cost), configuration.priceCoefficient).toFixed(2);
  };
  const markSpecPriceManual = (row: SpecRow, levelId: number) => {
    row.markupPrices[levelId].priceSource = 'manual';
    row.markupPrices[levelId].exactCoefficient = undefined;
    row.markupPrices[levelId].sourceConfigurationId = undefined;
  };
  const handleMarkupCoefficientChange = (row: SpecRow, configurationId: number, value: unknown) => {
    const editor = row.markupPrices[configurationId];
    if (!editor) return;
    editor.exactCoefficient = undefined;
    editor.coefficient = String(value ?? '');
    if (!isValidSpecPriceNumber(editor.coefficient)) return;
    const cost = decimalNumber(row.cost);
    const coefficient = decimalNumber(editor.coefficient);
    if (cost !== null && coefficient !== null && coefficient >= 0) editor.price = guideAmount(cost, coefficient).toFixed(2);
  };
  const handleMarkupPriceChange = (row: SpecRow, configurationId: number, value: unknown) => {
    const editor = row.markupPrices[configurationId];
    if (!editor) return;
    editor.exactCoefficient = undefined;
    editor.price = String(value ?? '');
    if (!isValidSpecPriceNumber(editor.price)) return;
    const cost = decimalNumber(row.cost);
    const price = decimalNumber(editor.price);
    if (cost !== null && cost > 0 && price !== null && price >= 0) editor.coefficient = supplyRate(price, cost);
  };
  const syncBatchPriceByCoefficient = (coefficientField: DecimalField, priceField: DecimalField) => {
    if (!isValidSpecPriceNumber(batchFillForm.cost) || !isValidSpecPriceNumber(batchFillForm[coefficientField])) return;
    const cost = decimalNumber(batchFillForm.cost);
    const coefficient = decimalNumber(batchFillForm[coefficientField]);
    if (cost === null || coefficient === null) return;
    batchFillForm[priceField] = (priceField === 'guide' ? guideAmount(cost, coefficient) : cost * coefficient).toFixed(2);
  };
  const syncBatchCoefficientByPrice = (priceField: DecimalField, coefficientField: DecimalField) => {
    if (!isValidSpecPriceNumber(batchFillForm.cost) || !isValidSpecPriceNumber(batchFillForm[priceField])) return;
    const cost = decimalNumber(batchFillForm.cost);
    const price = decimalNumber(batchFillForm[priceField]);
    if (cost === null || cost === 0 || price === null) return;
    batchFillForm[coefficientField] = supplyRate(price, cost);
  };
  const handleBatchMarkupChange = (id: number, field: 'coefficient' | 'price', value: unknown) => {
    const editor = batchMarkupPrices.value[id];
    editor[field] = String(value ?? '');
    if (!batchFillForm.cost && editor[field]) editor[field === 'price' ? 'coefficient' : 'price'] = '';
    if (!isValidSpecPriceNumber(editor[field]) || !isValidSpecPriceNumber(batchFillForm.cost)) return;
    const cost = decimalNumber(batchFillForm.cost);
    const amount = decimalNumber(editor[field]);
    if (cost === null || amount === null) return;
    if (field === 'coefficient') editor.price = guideAmount(cost, amount).toFixed(2);
    else if (cost > 0) editor.coefficient = supplyRate(amount, cost);
  };
  const handleBatchCostChange = (value: unknown) => {
    batchFillForm.cost = String(value ?? '');
    if (!isValidSpecPriceNumber(batchFillForm.cost)) return;
    syncBatchPriceByCoefficient('guideCoefficient', 'guide');
    for (const [id, editor] of Object.entries(batchMarkupPrices.value)) {
      handleBatchMarkupChange(Number(id), 'coefficient', editor.coefficient);
    }
  };
  const handleBatchCoefficientChange = (coefficientField: DecimalField, priceField: DecimalField, value: unknown) => {
    batchFillForm[coefficientField] = String(value ?? '');
    if (!batchFillForm.cost && batchFillForm[coefficientField]) batchFillForm[priceField] = '';
    syncBatchPriceByCoefficient(coefficientField, priceField);
  };
  const handleBatchPriceChange = (priceField: DecimalField, coefficientField: DecimalField, value: unknown) => {
    batchFillForm[priceField] = String(value ?? '');
    if (!batchFillForm.cost && batchFillForm[priceField]) batchFillForm[coefficientField] = '';
    syncBatchCoefficientByPrice(priceField, coefficientField);
  };
  return {
    decimalNumber,
    handleSpecCostChange,
    handleSpecCoefficientChange,
    handleSpecPriceChange,
    toggleGuidePriceSource,
    markGuidePriceManual,
    toggleSpecPriceSource,
    markSpecPriceManual,
    handleMarkupCoefficientChange,
    handleMarkupPriceChange,
    handleBatchMarkupChange,
    handleBatchCostChange,
    handleBatchCoefficientChange,
    handleBatchPriceChange,
  };
};
