import { describe, expect, it } from 'vitest';
import {
  finishedStockFormIssue,
  finishedStockFormIssues,
  type FinishedStockValidationInput,
} from './finishedStockFormValidation';
import type { ProductForm, SpecRow } from './finishedStockPageModel';

const form = {
  name: '测试商品',
  detail: '<p>详情</p>',
} as ProductForm;
const row = {
  id: 1,
  cost: '10',
  guideCoefficient: '',
  guide: '',
  quantity: 1,
  markupPrices: {},
} as SpecRow;
const validSupplyInput: FinishedStockValidationInput = {
  client: 'supply-chain',
  operationsEdit: false,
  specMode: 'single',
  specDimensionsCount: 0,
  layeredFields: [],
  specRows: [row],
  priceLevelIds: [],
  form,
  attributeFields: [],
  salesAttributeFields: [],
  mainImageMediaId: 1,
  videoMediaId: 2,
  categoryId: 3,
  editingProduct: false,
};

describe('finished stock form validation across clients', () => {
  it('requires cost only when pricing, distinguishing a blank from zero', () => {
    const blank = { ...row, cost: '', guide: '0', guideCoefficient: '2' };
    const product = { ...validSupplyInput, specRows: [blank] };
    expect(finishedStockFormIssue(product)).toBeNull();
    expect(finishedStockFormIssue({ ...product, editingProduct: true })).toBeNull();
    const pricing = { ...product, operationsEdit: true, client: 'admin' as const };
    expect(finishedStockFormIssue(pricing)?.message).toContain('成本价');
    expect(finishedStockFormIssue({ ...pricing, specRows: [{ ...blank, cost: '0' }] })).toBeNull();
  });

  it('keeps product validation separate from guide-price rules', () => {
    expect(finishedStockFormIssue(validSupplyInput)).toBeNull();
    expect(
      finishedStockFormIssue({
        ...validSupplyInput,
        client: 'admin',
        guidePriceSettingCoefficient: 1.2,
      }),
    ).toMatchObject({ tab: 'sales', message: '请完善每条规格的成本价和指导价' });
  });

  it('reports a repeated layered combination before ordinary missing fields', () => {
    expect(
      finishedStockFormIssue({
        ...validSupplyInput,
        specMode: 'layered',
        specDimensionsCount: 1,
        layeredFields: ['material'],
        specRows: [
          { ...row, material: '木纹' },
          { ...row, id: 2, material: '木纹' },
        ] as SpecRow[],
        mainImageMediaId: undefined,
      }),
    ).toMatchObject({ kind: 'error', message: '销售规格组合重复，请重新编辑规格' });
  });
  it('collects media, name, attributes and specification issues together without changing first-reason compatibility', () => {
    const input = {
      ...validSupplyInput,
      mainImageMediaId: undefined,
      videoMediaId: undefined,
      form: { ...form, name: '', detail: '', material: '' },
      specRows: [],
      attributeFields: [{ key: 'material', label: '材质', required: true }],
    };
    const issues = finishedStockFormIssues(input);
    expect(issues.map((issue) => issue.message)).toEqual(
      expect.arrayContaining([
        '请上传商品主图',
        '请上传商品视频',
        '请输入宝贝详情',
        '请输入商品名称',
        '请填写材质',
        '请创建销售规格',
      ]),
    );
    expect(finishedStockFormIssue(input)).toEqual(issues[0]);
    expect(finishedStockFormIssues(validSupplyInput)).toEqual([]);
  });
});

it.each([0, null, undefined, 10])('validates supply-chain publication independently of read-only inventory %s', (quantity) => {
  expect(finishedStockFormIssues({ ...validSupplyInput, specRows: [{ ...row, quantity: quantity ?? null }] })).toEqual([]);
});
