import { mount } from '@vue/test-utils';
import { it, expect, vi, afterEach } from 'vitest';
import FinishedSalesLogTable from './FinishedSalesLogTable.vue';
const loginUser = vi.hoisted(() => ({ clientCode: 'admin' }));
vi.mock('@/services/auth', () => ({ getLoginUser: () => loginUser }));
afterEach(() => {
  loginUser.clientCode = 'admin';
});
it('joins historical prices by variant and uses edit form column order', () => {
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      snapshot: {
        销售规格: [
          { variantKey: '2', variantLabel: '规格2', stock: 3 },
          { variantKey: '1', variantLabel: '规格1', stock: 1 },
        ],
        指导价: [
          { variantKey: '1', costPrice: 1000, price: 5000 },
          { variantKey: '2', costPrice: 1200, price: 6000 },
        ],
        层级价格: [{ variantKey: '2', storeLevelId: 1, storeLevelName: '1级合伙人', price: 1320 }],
      },
      other: {},
    },
  });
  const vm = wrapper.vm as unknown as { rows: any[]; columns: { title: string }[] };
  expect(vm.columns.map((c) => c.title)).toEqual(['商品规格', '成本价', '指导价', '1级合伙人', '数量']);
  expect(vm.rows[0]).toMatchObject({
    specText: '规格2',
    cost: 1200,
    quantity: 3,
    guide: { price: 6000 },
    level_1: { price: 1320 },
  });
});
it('can render price-only historical records without inventing quantity', () => {
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      snapshot: { 指导价: [{ variantKey: '1', variantLabel: '规格1', costPrice: 1000, price: 5000 }] },
      other: {},
    },
  });
  const vm = wrapper.vm as unknown as { rows: any[] };
  expect(vm.rows).toHaveLength(1);
  expect(vm.rows[0].quantity).toBeUndefined();
  expect(vm.rows[0].cost).toBe(1000);
});
it('marks only changed cells and matches specifications when merchant code changes', () => {
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      highlightChanges: true,
      snapshot: {
        销售规格: [{ variantKey: 'new', variantLabel: '规格1', stock: 2 }],
        指导价: [{ variantKey: 'new', costPrice: 10, priceCoefficient: 2, price: 20 }],
      },
      other: {
        销售规格: [{ variantKey: 'old', variantLabel: '规格1', stock: 1 }],
        指导价: [{ variantKey: 'old', costPrice: 10, priceCoefficient: 2, price: 20 }],
      },
    },
  });
  const vm = wrapper.vm as unknown as { rows: any[]; changedCell: (row: any, key: string) => boolean };
  expect(vm.changedCell(vm.rows[0], 'specText')).toBe(false);
  expect(vm.changedCell(vm.rows[0], 'quantity')).toBe(true);
  expect(vm.changedCell(vm.rows[0], 'cost')).toBe(false);
  expect(vm.changedCell(vm.rows[0], 'guide')).toBe(false);
  expect(vm.changedCell(vm.rows[0], 'specText')).toBe(false);
});

it('shows supply-chain historical variant costs without platform pricing columns', () => {
  loginUser.clientCode = 'supply-chain';
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      snapshot: {
        销售规格: [
          { variantKey: 'a', variantLabel: '规格A', stock: 2, costPrice: 0 },
          { variantKey: 'b', variantLabel: '规格B', stock: 3, costPrice: 1200 },
          { variantKey: 'c', variantLabel: '历史未记录成本', stock: 1 },
        ],
        指导价: [{ variantKey: 'b', costPrice: 9999, price: 20000 }],
        层级价格: [{ variantKey: 'b', storeLevelId: 1, storeLevelName: '1级合伙人', price: 15000 }],
      },
      other: {},
    },
  });
  const vm = wrapper.vm as unknown as {
    rows: any[];
    columns: { title: string; cell: (render: null, context: { row: any }) => { children: unknown } }[];
  };
  expect(vm.columns.map((c) => c.title)).toEqual(['商品规格', '成本价', '数量']);
  expect(vm.rows.map((row) => row.cost)).toEqual([0, 1200, undefined]);
  const cost = vm.columns.find((column) => column.title === '成本价')!;
  expect(cost.cell(null, { row: vm.rows[0] }).children).toEqual(['0.00']);
  expect(cost.cell(null, { row: vm.rows[2] }).children).toEqual(['-']);
});
it('compares before and after costs directly from the supply-chain variant snapshots', () => {
  loginUser.clientCode = 'supply-chain';
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      highlightChanges: true,
      snapshot: { 销售规格: [{ variantKey: 'a', variantLabel: '规格A', stock: 2, costPrice: 1200 }] },
      other: { 销售规格: [{ variantKey: 'a', variantLabel: '规格A', stock: 2, costPrice: 1000 }] },
    },
  });
  const vm = wrapper.vm as unknown as { rows: any[]; changedCell: (row: any, key: string) => boolean };
  expect(vm.rows[0].cost).toBe(1200);
  expect(vm.changedCell(vm.rows[0], 'cost')).toBe(true);
  expect(vm.changedCell(vm.rows[0], 'quantity')).toBe(false);
});

it('uses stored sales field order instead of JSON object key order', async () => {
  loginUser.clientCode = 'supply-chain';
  const snapshot = {
    销售规格: [{ skuId: 1, variantLabel: '规格', salesAttributes: { attribute_2: '白', attribute_12: '木' } }],
    销售属性名称: { attribute_2: '颜色', attribute_12: '材质' },
    字段顺序: { sales: ['attribute_12', 'attribute_2'] },
  };
  const wrapper = mount(FinishedSalesLogTable, { shallow: true, props: { snapshot, other: {} } });
  const vm = wrapper.vm as unknown as { columns: { title: string }[] };
  expect(vm.columns.slice(-2).map((col) => col.title)).toEqual(['材质', '颜色']);
  await wrapper.setProps({ snapshot: { ...snapshot, 字段顺序: undefined } });
  expect(vm.columns.slice(-2).map((col) => col.title)).toEqual(['颜色', '材质']);
});

it.each(['single', 'layered'])(
  'renders store sale snapshots for %s specifications with changed cell highlighting',
  (displayMode) => {
    const before = {
      skuId: 101,
      variantLabel: '餐桌',
      stock: 2,
      displayMode,
      salesAttributes: displayMode === 'layered' ? { color: '白色' } : {},
      saleCoefficient: 1.5,
      salePrice: 150,
      priceMode: 'auto',
    };
    const after = { ...before, saleCoefficient: 2, salePrice: 200, priceMode: 'manual' };
    const common = {
      规格维度: [{ key: 'color', name: '颜色' }],
      指导价: [{ skuId: 101, price: 500 }],
      层级价格: [{ skuId: 101, storeLevelId: 1, storeLevelName: '门店级别', price: 100 }],
    };
    const wrapper = mount(FinishedSalesLogTable, {
      shallow: true,
      props: {
        snapshot: { ...common, 销售规格: [after] },
        other: { ...common, 销售规格: [before] },
        storeMode: true,
        highlightChanges: true,
      },
    });
    const vm = wrapper.vm as unknown as {
      rows: any[];
      columns: any[];
      changedCell: (row: any, key: string) => boolean;
    };
    expect(vm.columns.map((column) => column.title)).toEqual([
      displayMode === 'layered' ? '颜色' : '商品规格',
      '指导价',
      '门店级别价',
      '商品售价',
      '数量',
    ]);
    expect(vm.rows[0].sale).toMatchObject({ saleCoefficient: 2, salePrice: 200, priceMode: 'manual' });
    expect(vm.changedCell(vm.rows[0], 'sale')).toBe(true);
    expect(vm.changedCell(vm.rows[0], 'guide')).toBe(false);
  },
);

it.each([2, 3])('keeps %i-layer log rows in the recorded branches until the first group has no active children', (depth) => {
  const dimensions = [
    { key: 'color', name: '颜色', values: ['白', '黑'] },
    ...(depth === 3 ? [{ key: 'material', name: '材质', values: ['木'] }] : []),
    { key: 'size', name: '尺寸', values: ['10010', '10011'] },
  ];
  const variant = (skuId: number, color: string, size: string, specRemoval?: 'pending' | 'handled') => ({
    skuId, variantLabel: size, specRemoval, displayMode: 'layered', stock: 1,
    salesAttributes: { color, material: '木', size },
  });
  const before = { 规格维度: dimensions, 销售规格: [
    variant(1, '白', '10010', 'pending'), variant(2, '白', '10011', 'handled'),
    variant(3, '黑', '10010'), variant(4, '黑', '10011'),
  ] };
  const after = { ...before, 销售规格: [
    variant(1, '白', '10010', 'handled'), variant(2, '白', '10011', 'handled'),
    variant(3, '黑', '10010'), variant(4, '黑', '10011'),
  ] };
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: { snapshot: before, other: after, side: 'before', highlightChanges: true },
  });
  const vm = wrapper.vm as unknown as {
    rows: Record<string, unknown>[];
    rowState: (row: Record<string, unknown>) => string;
    span: (cell: { rowIndex: number; col: { colKey: string } }) => { rowspan?: number };
  };
  expect(vm.rows.map((row) => row.skuId)).toEqual([1, 2, 3, 4]);
  expect(vm.rowState(vm.rows[0])).toBe('removed');
  expect(vm.rowState(vm.rows[1])).toBe('deleted');
  expect(vm.span({ rowIndex: 0, col: { colKey: 'color' } }).rowspan).toBe(2);

  return wrapper.setProps({ snapshot: after, other: before, side: 'after' }).then(async () => {
    expect(vm.rows.map((row) => row.skuId)).toEqual([3, 4]);
    expect(vm.rows.map((row) => row.color)).toEqual(['黑', '黑']);
    expect(vm.span({ rowIndex: 0, col: { colKey: 'color' } }).rowspan).toBe(2);

    const all10011Removed = { ...after, 销售规格: [...after.销售规格.slice(0, 3), variant(4, '黑', '10011', 'handled')] };
    await wrapper.setProps({ snapshot: all10011Removed, other: after });
    expect(vm.rows.map((row) => row.skuId)).toEqual([3]);
    expect(vm.rows.map((row) => row.color)).toEqual(['黑']);
  });
});

it('shows a single-layer deletion in the before comparison and hides it afterward', async () => {
  const first = { skuId: 1, variantLabel: '删除', displayMode: 'single' };
  const second = { skuId: 2, variantLabel: '保留', displayMode: 'single' };
  const before = { 销售规格: [first, second] };
  const after = { 销售规格: [{ ...first, specRemoval: 'handled' }, second] };
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: { snapshot: before, other: after, side: 'before', highlightChanges: true },
  });
  const vm = wrapper.vm as unknown as { rows: Record<string, unknown>[]; rowState: (row: Record<string, unknown>) => string };
  expect(vm.rows.map((row) => row.skuId)).toEqual([1, 2]);
  expect(vm.rowState(vm.rows[0])).toBe('removed');
  await wrapper.setProps({ snapshot: after, other: before, side: 'after' });
  expect(vm.rows.map((row) => row.skuId)).toEqual([2]);
  expect(wrapper.text()).not.toContain('已删除销售规格');
});

it('does not create a separate deletion table when the historical structure differs', () => {
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      supplyEdit: true,
      side: 'after',
      snapshot: {
        销售规格: [{ skuId: 2, displayMode: 'layered', salesAttributes: { color: '白' } }],
        规格维度: [{ key: 'color', name: '颜色' }],
      },
      other: { 销售规格: [{ skuId: 1, variantLabel: '删除', displayMode: 'single' }] },
    },
  });
  const vm = wrapper.vm as unknown as { rows: Record<string, unknown>[] };
  expect(vm.rows.map((row) => row.skuId)).toEqual([2]);
  expect(wrapper.text()).not.toContain('已删除销售规格');
});

it.each([
  ['supply-chain', 'single'],
  ['supply-chain', 'layered'],
  ['admin', 'single'],
  ['admin', 'layered'],
  ['store', 'single'],
  ['store', 'layered'],
])('renders empty historical values as a dash and retains zero for %s/%s', (client, mode) => {
  loginUser.clientCode = client;
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      storeMode: client === 'store',
      snapshot: {
        销售规格: [
          {
            skuId: 1,
            displayMode: mode,
            variantLabel: '',
            stock: 0,
            costPrice: 0,
            salesAttributes: { color: '', extra: null },
          },
        ],
        规格维度: mode === 'layered' ? [{ key: 'color', name: '颜色' }] : [],
        指导价: [{ skuId: 1, price: null }],
      },
      other: {},
    },
  });
  const vm = wrapper.vm as unknown as { rows: any[]; columns: any[] };
  for (const key of ['color', 'extra']) {
    expect(vm.columns.find((column) => column.colKey === key).cell(null, { row: vm.rows[0] }).children).toEqual(['-']);
  }
  expect(vm.columns.find((column) => column.colKey === 'quantity').cell(null, { row: vm.rows[0] }).children).toEqual([
    '0',
  ]);
});

it('keeps missing tier columns and shows the recorded reason for each SKU', () => {
  const wrapper = mount(FinishedSalesLogTable, {
    shallow: true,
    props: {
      snapshot: {
        销售规格: [{ skuId: 1, variantLabel: '规格1', stock: 2 }],
        层级价格: [
          { skuId: 1, storeLevelId: 25, storeLevelName: '华东中心店', missingReason: '未配置价格系数，未生成价格' },
        ],
      },
      other: {},
    },
  });
  const vm = wrapper.vm as unknown as { rows: any[]; columns: any[] };
  const column = vm.columns.find((item) => item.colKey === 'level_25');
  expect(column.title).toBe('华东中心店');
  const content = column.cell(null, { row: vm.rows[0] });
  expect(content.children[0].props.theme).toBe('error');
  expect(content.children[0].children.default()).toBe('未配置价格系数，未生成价格');
  expect(vm.rows[0].level_25.price).toBeUndefined();
});

it.each([
  { client: 'supply-chain', legacyPending: false },
  { client: 'admin', legacyPending: true },
  { client: 'admin', legacyPending: false },
  { client: 'store', legacyPending: true },
  { client: 'store', legacyPending: false },
])('shows a newly active SKU only after confirmation for $client (legacy pending: $legacyPending)', ({ client, legacyPending }) => {
  loginUser.clientCode = client;
  const kept = [
    { skuId: 1, variantLabel: '原规格一', stock: 2, displayMode: 'single' },
    { skuId: 2, variantLabel: '原规格二', stock: 1, displayMode: 'single' },
  ];
  const added = { skuId: 3, variantLabel: '新增规格', stock: 1, displayMode: 'single' };
  const before = { 销售规格: legacyPending ? [...kept, { ...added, specPricingPending: true }] : kept };
  const after = { 销售规格: [...kept, added] };
  const comparison = (side: 'before' | 'after', snapshot: typeof before, other: typeof before) => {
    const wrapper = mount(FinishedSalesLogTable, {
      shallow: true,
      props: { side, snapshot, other, supplyEdit: client === 'supply-chain', storeMode: client === 'store' },
    });
    return (wrapper.vm as unknown as { rows: { skuId: number; specLogState: string }[] }).rows;
  };
  expect(comparison('before', before, after).map((row) => row.skuId)).toEqual([1, 2]);
  const afterRows = comparison('after', after, before);
  expect(afterRows.map((row) => row.skuId)).toEqual([1, 2, 3]);
  expect(afterRows.map((row) => row.specLogState)).toEqual(['', '', 'added']);
});

it('marks a restored SKU as added and labels it below its last dimension', () => {
  const 规格维度 = [
    { key: 'color', name: '颜色', values: ['白', '黑'] },
    { key: 'size', name: '尺寸', values: ['10003'] },
  ];
  const survivor = { skuId: 1, variantLabel: '白 / 10003', displayMode: 'layered', stock: 1, salesAttributes: { color: '白', size: '10003' } };
  const restored = { ...survivor, skuId: 2, variantLabel: '黑 / 10003', salesAttributes: { color: '黑', size: '10003' } };
  const before = {
    规格维度,
    销售规格: [
      survivor,
      { ...restored, specRemoval: 'handled', peerSkuIds: [99] },
      { ...restored, skuId: 3, specRemoval: 'handled', peerSkuIds: [99] },
    ],
  };
  const after = { 规格维度, 销售规格: [survivor, restored] };
  const compare = (side: 'before' | 'after', snapshot: typeof after, other: typeof after) => mount(FinishedSalesLogTable, {
    shallow: true,
    props: { side, snapshot, other, supplyEdit: true },
  }).vm as unknown as { rows: Array<Record<string, unknown>>; columns: Array<{ colKey: string; cell: Function }> };
  const previous = compare('before', before, after);
  expect(previous.rows.map((row) => row.skuId)).toEqual([1, 2]);
  expect(previous.rows[1]).toMatchObject({ skuId: 2, specLogState: 'deleted' });
  const current = compare('after', after, before);
  expect(current.rows[0]).toMatchObject({ skuId: 1, specLogState: '' });
  expect(current.rows[1]).toMatchObject({ skuId: 2, specLogState: 'added' });
  const size = current.columns.find((column) => column.colKey === 'size')!;
  const cell = size.cell(null, { row: current.rows[1], rowIndex: 1 });
  expect(cell.props.class).toContain('sales-value-added');
  expect(cell.children[1].children[0].children.default()).toBe('供应链新增');
});

it('retains an archived specification in both snapshots when its original group still has a SKU', () => {
  const 规格维度 = [
    { key: 'color', name: '颜色', values: ['选项1', '选项2', '选项3'] },
    { key: 'size', name: '尺寸', values: ['10003', '10004'] },
  ];
  const first = {
    skuId: 1, displayMode: 'layered', salesAttributes: { color: '选项1', size: '10003' },
    specRemoval: 'handled', peerSkuIds: [],
  };
  const second = { skuId: 2, displayMode: 'layered', salesAttributes: { color: '选项2', size: '10003' } };
  const third = {
    skuId: 3, displayMode: 'layered', salesAttributes: { color: '选项3', size: '10003' },
    specRemoval: 'pending', peerSkuIds: [1, 2],
  };
  const anotherFirst = { skuId: 6, displayMode: 'layered', salesAttributes: { color: '选项1', size: '10004' } };
  const anotherThird = { skuId: 7, displayMode: 'layered', salesAttributes: { color: '选项3', size: '10004' } };
  const older = { ...first, skuId: 4, peerSkuIds: [5] };
  const before = {
    规格维度,
    销售规格: [first, anotherFirst, second, third, anotherThird, older, { ...third, skuId: 5, specRemoval: 'handled', peerSkuIds: [4] }],
  };
  const after = { 规格维度, 销售规格: before.销售规格.map((row) =>
    row.skuId === 3 ? { ...row, specRemoval: 'handled' } : row) };
  for (const side of ['before', 'after'] as const) {
    const wrapper = mount(FinishedSalesLogTable, {
      shallow: true,
      props: { side, snapshot: side === 'before' ? before : after, other: side === 'before' ? after : before, supplyEdit: true },
    });
    const { rows } = wrapper.vm as unknown as { rows: Array<{ skuId: number; specLogState: string }> };
    expect(rows.map((row) => row.skuId)).toEqual([1, 6, 2, 3, 7]);
    expect(rows[0].specLogState).toBe('deleted');
    expect(rows[3].specLogState).toBe(side === 'before' ? 'removed' : 'deleted');
  }
});

it('shows a new same-name group independently of the retired group in the historical comparison', () => {
  const dimensions = [
    { key: 'color', name: '颜色', values: ['选项1', '选项2'] },
    { key: 'size', name: '尺寸', values: ['10061'] },
  ];
  const original = {
    skuId: 101, displayMode: 'layered', salesAttributes: { color: '选项2', size: '10061' },
    specGroupIds: { color: 'original-2', size: 'size-1' },
  };
  const peer = { ...original, skuId: 102, salesAttributes: { color: '选项1', size: '10061' },
    specGroupIds: { color: 'original-1', size: 'size-1' } };
  const created = { ...original, skuId: 104, specGroupIds: { color: 'new-2', size: 'size-1' } };
  const before = { 规格维度: dimensions, 销售规格: [original, peer] };
  const after = { 规格维度: dimensions, 销售规格: [{ ...original, specRemoval: 'handled' }, peer, created] };
  const wrapper = mount(FinishedSalesLogTable, { shallow: true, props: { snapshot: after, other: before, side: 'after' } });
  const vm = wrapper.vm as unknown as { rows: { skuId: number; specLogState: string }[] };
  expect(vm.rows.map((row) => row.skuId)).toEqual([102, 104]);
  expect(vm.rows[1].specLogState).toBe('added');
});
