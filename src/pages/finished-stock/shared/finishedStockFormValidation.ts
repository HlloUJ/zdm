import { isPositiveIntegerQuantity } from '@/utils/quantityInput';
import { isValidSpecPriceNumber } from '../management/priceValidation';
import type {
  FormSectionKey,
  LayeredSpecField,
  ProductForm,
  SpecMode,
  SpecRow,
  StockItem,
} from './finishedStockPageModel';

type FormField = { key: string; label: string; required: boolean };
type FormIssue = { kind: 'error' | 'warning'; message: string; tab?: FormSectionKey; operation?: true };

export interface FinishedStockValidationInput {
  client: 'admin' | 'supply-chain';
  commodityLabel?: string;
  operationsEdit: boolean;
  specMode: SpecMode;
  specDimensionsCount: number;
  layeredFields: LayeredSpecField[];
  specRows: SpecRow[];
  priceLevelIds: number[];
  form: ProductForm;
  attributeFields: FormField[];
  salesAttributeFields: FormField[];
  mainImageMediaId?: number;
  videoMediaId?: number;
  categoryId?: number;
  editingProduct: boolean;
  previousProduct?: StockItem;
  guidePriceSettingCoefficient?: number;
}

export const isValidSpecQuantity = (value: unknown) =>
  String(value ?? '').trim() !== '' && Number.isFinite(Number(value)) && Number(value) > 0;

const publishedVariant = (row: SpecRow, product?: StockItem | null) =>
  product?.firstShelved && row.skuId != null ? product.variants.find((variant) => variant.id === row.skuId) : undefined;

export function isValidSourceSpecCost(row: SpecRow, product?: StockItem | null) {
  const previous = publishedVariant(row, product);
  return isValidSpecPriceNumber(row.cost) || (previous != null && previous.costPrice == null && !row.cost.trim());
}

export function isValidSourceSpecQuantity(row: SpecRow, product?: StockItem | null) {
  if (isPositiveIntegerQuantity(row.quantity)) return true;
  if (row.quantity !== 0) return false;
  return row.allowOversell === true ||
    (row.skuId != null && product?.variants.some((variant) => variant.id === row.skuId && variant.stock === 0) === true);
}

export function validBatchQuantity(quantity: number | null, rows: SpecRow[], allowOversell?: boolean) {
  return quantity == null || isPositiveIntegerQuantity(quantity) ||
    (quantity === 0 && rows.every((row) => allowOversell ?? row.allowOversell === true));
}

function priceLevelsComplete(row: SpecRow, priceLevelIds: number[]) {
  return priceLevelIds.every((id) => {
    const editor = row.markupPrices[id];
    return isValidSpecPriceNumber(editor?.coefficient) && isValidSpecPriceNumber(editor?.price);
  });
}

export function isOperationsSpecPriceComplete(row: SpecRow, priceLevelIds: number[]) {
  return isValidSpecPriceNumber(row.guideCoefficient) && isValidSpecPriceNumber(row.guide)
    && priceLevelsComplete(row, priceLevelIds);
}

export function finishedStockFormIssues(input: FinishedStockValidationInput): FormIssue[] {
  const issues: FormIssue[] = [];
  const { client, specRows, priceLevelIds } = input;
  if (input.operationsEdit) {
    const valid = specRows.length > 0 && specRows.every((row) => isOperationsSpecPriceComplete(row, priceLevelIds));
    return valid ? [] : [{ kind: 'warning', message: '请完善每条规格的指导价和合伙人价格' }];
  }
  const reactivatedRows = specRows.filter((row) => row.reactivatedFromSkuId != null);
  if (input.specMode === 'single' && reactivatedRows.length) {
    const names = specRows.map((row) => row.specText.trim());
    if (reactivatedRows.some((row) => !row.specText.trim())) {
      issues.push({ kind: 'warning', tab: 'sales', message: '请输入商品规格' });
    } else if (new Set(names).size !== names.length) {
      issues.push({ kind: 'error', message: '商品规格名称不能重复' });
    }
  }
  if (input.specMode === 'layered' && specRows.length) {
    if (reactivatedRows.some((row) => input.layeredFields.some((key) => !String(row[key] ?? '').trim()))) {
      issues.push({ kind: 'error', message: '请补充每条规格的属性值' });
    }
    if (!input.specDimensionsCount) {
      issues.push({ kind: 'error', message: '请先编辑并确认分层规格，补齐属性顺序' });
    }
    const combinations = specRows.map((row) => JSON.stringify(input.layeredFields.map((key) => row[key])));
    if (new Set(combinations).size !== combinations.length) {
      issues.push({ kind: 'error', message: '销售规格组合重复，请重新编辑规格' });
    }
  }
  const pricesComplete = specRows.every(
    (row) =>
      (client === 'supply-chain' ? isValidSourceSpecCost(row, input.previousProduct) : isValidSpecPriceNumber(row.cost)) &&
      (client !== 'admin' || (isValidSpecPriceNumber(row.guideCoefficient) && isValidSpecPriceNumber(row.guide))) &&
      priceLevelsComplete(row, priceLevelIds),
  );
  const missingAttribute = input.attributeFields.find(
    (field) =>
      field.required &&
      !String(input.form[field.key] ?? '').trim() &&
      !(
        input.previousProduct &&
        !String(
          input.previousProduct.attributes.find((entry) => `attribute_${entry.attributeId}` === field.key)?.value ?? '',
        ).trim()
      ),
  );
  const missingSalesAttribute = input.salesAttributeFields.find(
    (field) =>
      field.required &&
      specRows.some(
        (row) =>
          !String(row[field.key] ?? '').trim() &&
          !(
            row.skuId != null &&
            input.previousProduct?.variants.some(
              (variant) => variant.id === row.skuId && !String(variant.salesAttributes?.[field.key] ?? '').trim(),
            )
          ),
      ),
  );
  const checks: { valid: boolean; tab: FormSectionKey; message: string; operation?: true }[] = [
    { valid: Boolean(input.mainImageMediaId), tab: 'description', message: '请上传商品主图' },
    { valid: Boolean(input.videoMediaId), tab: 'description', message: '请上传商品视频' },
    { valid: Boolean(input.form.detail.trim()), tab: 'description', message: '请输入宝贝详情' },
    { valid: Boolean(input.form.name.trim()), tab: 'base', message: '请输入商品名称' },
    {
      valid: !missingAttribute,
      tab: 'base',
      message: `请填写${missingAttribute?.label ?? '必填商品属性'}`,
    },
    { valid: Boolean(input.form.supplier), tab: 'base', message: '请选择供应商' },
    { valid: input.categoryId != null, tab: 'base', message: '请选择商品分类' },
    { valid: specRows.length > 0, tab: 'sales', message: input.editingProduct ? '至少保留一个规格' : '请创建销售规格' },
    {
      valid: specRows.every((row) =>
        client === 'supply-chain'
          ? isValidSourceSpecQuantity(row, input.previousProduct)
          : isValidSpecQuantity(row.quantity),
      ),
      tab: 'sales',
      message: client === 'supply-chain' ? '请填写整数数量，不允许超卖时数量应大于 0' : '请输入每条规格大于 0 的数量',
    },
    {
      valid: !missingSalesAttribute,
      tab: 'sales',
      message: `请填写每条规格的${missingSalesAttribute?.label ?? '必填销售属性'}`,
    },
    {
      valid: client !== 'admin' || input.editingProduct || input.guidePriceSettingCoefficient != null,
      tab: 'sales',
      message: `请先配置${input.commodityLabel ?? '成品'}指导价默认系数`,
      operation: true,
    },
    {
      valid: pricesComplete,
      tab: 'sales',
      message: client === 'admin' ? '请完善每条规格的成本价和指导价' : '请完善每条规格的成本价',
    },
    { valid: client !== 'admin' || Boolean(input.form.shelfNow), tab: 'sales', message: '请选择上架方式' },
  ];
  return [
    ...issues,
    ...checks
      .filter((item) => !item.valid)
      .map((item): FormIssue => ({
        kind: 'warning',
        tab: item.tab,
        message: item.message,
        ...(item.operation ? { operation: true } : {}),
      })),
  ];
}

/** Compatibility for consumers that need the original first rejection reason. */
export function finishedStockFormIssue(input: FinishedStockValidationInput): FormIssue | null {
  return finishedStockFormIssues(input)[0] ?? null;
}
