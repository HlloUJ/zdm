import { describe, expect, it } from 'vitest';
import { createSpecEditorCellSpan, dimensionsWithRemovedSpecs, mergeRemovedSpecRows, visibleSalesSpecRows, withSpecEditorCellStyles } from '../shared/inlineRemovedSpecs';
import { reactive } from 'vue';
import { copySpecDimensions, editableSalesFields, layeredCellSpan, orderLayeredRows } from './layeredSpecs';

const dimensions = [
  { key: 'attribute_2', name: '尺寸', values: ['大', '小'] },
  { key: 'attribute_1', name: '颜色', values: ['白', '黑'] },
];

it('先还原最近删除的行和属性选项，保留删除前的顺序', () => {
  type Row = { id: number; snapshot?: { skuPosition: number; removalRevision: number } };
  const active: Row[] = [{ id: 72 }, { id: 64 }, { id: 88 }];
  const archived: Row[] = [
    { id: 15, snapshot: { skuPosition: 0, removalRevision: 8 } },
    { id: 21, snapshot: { skuPosition: 1, removalRevision: 9 } },
  ];
  expect(mergeRemovedSpecRows(active, archived, (row) => row.id, (row) => row.snapshot).map((row) => row.id))
    .toEqual([15, 72, 21, 64, 88]);
  expect(dimensionsWithRemovedSpecs([{ key: 'size', name: '尺寸', values: ['中', '小'] }], [
    { skuId: 15, state: 'removed', snapshot: {
      skuPosition: 0, removalRevision: 8,
      variant: { variantLabel: '大', salesAttributes: { size: '大' } },
      dimensions: [{ key: 'size', name: '尺寸', values: ['大'], valuePosition: 0 }],
    } },
  ], true)[0].values).toEqual(['大', '中', '小']);
});

describe('分层规格保存与回填', () => {
  it('保留非模板顺序和选项顺序，支持从响应式商品读取，草稿修改不污染原记录', () => {
    const saved = reactive(JSON.parse(JSON.stringify(dimensions)));
    const restored = copySpecDimensions(saved);
    expect(restored).toEqual(dimensions);
    restored.reverse();
    restored[0].values.reverse();
    expect(saved).toEqual(dimensions);
  });

  it('按属性和选项的嵌套顺序恢复行，价格库存编码保持绑定', () => {
    const rows = [
      { attribute_2: '小', attribute_1: '黑', merchantCode: '4', cost: '40', quantity: 4 },
      { attribute_2: '大', attribute_1: '黑', merchantCode: '2', cost: '20', quantity: 2 },
      { attribute_2: '小', attribute_1: '白', merchantCode: '3', cost: '30', quantity: 3 },
      { attribute_2: '大', attribute_1: '白', merchantCode: '1', cost: '10', quantity: 1 },
    ];
    const ordered = orderLayeredRows(rows, dimensions);
    expect(ordered.map((row) => row.merchantCode)).toEqual(['1', '2', '3', '4']);
    expect(ordered[0]).toBe(rows[3]);
    expect(ordered[0].quantity).toBe(1);
    expect(ordered[0].cost).toBe('10');
    expect(rows[0].merchantCode).toBe('4');
  });

  it('批量填写排除组合属性，非组合属性可填写，单层保持原行为', () => {
    const fields = ['attribute_1', 'attribute_2', 'attribute_3'].map((key) => ({ key }));
    expect(
      editableSalesFields(
        fields,
        dimensions.map((item) => item.key),
      ),
    ).toEqual([{ key: 'attribute_3' }]);
    expect(editableSalesFields(fields, [])).toEqual(fields);
  });
});

describe('价格编辑器分层单元格', () => {
  it('只在相同上级属性内合并，不跨尺寸合并颜色，不合并价格列', () => {
    const values = [
      ['大', '白'],
      ['大', '黑'],
      ['小', '黑'],
      ['小', '白'],
    ];
    expect(layeredCellSpan(values, 0, 0)).toEqual({ rowspan: 2, colspan: 1 });
    expect(layeredCellSpan(values, 1, 0)).toEqual({ rowspan: 0, colspan: 0 });
    expect(layeredCellSpan(values, 2, 0)).toEqual({ rowspan: 2, colspan: 1 });
    expect(layeredCellSpan(values, 1, 1)).toEqual({ rowspan: 1, colspan: 1 });
    expect(layeredCellSpan(values, 2, 1)).toEqual({ rowspan: 1, colspan: 1 });
    expect(layeredCellSpan(values, 0, -1)).toEqual({});
  });
});

describe('分层规格的共用单元格', () => {
  const fields = ['group', 'subgroup', 'option'];
  const rows = [
    { group: '选项2', subgroup: '5623', option: '甲', removedSpec: { handled: true } },
    { group: '选项2', subgroup: '5623', option: '乙', removedSpec: { handled: true } },
    { group: '选项2', subgroup: '5624', option: '甲', removedSpec: { handled: false } },
    { group: '选项2', subgroup: '5624', option: '乙' },
  ];
  const column = (colKey: string) => ({ colKey });

  it.each([2, 3])('%i 层规格沿用原合并范围，共用单元格与实际删除行分别着色', (layers) => {
    const span = createSpecEditorCellSpan(rows, fields.slice(0, layers));
    expect(span({ rowIndex: 0, col: column('group') })).toEqual({ rowspan: 4, colspan: 1 });
    expect(span({ rowIndex: 0, col: column('subgroup') })).toEqual({ rowspan: layers === 3 ? 2 : 1, colspan: 1 });
    expect(span({ rowIndex: 1, col: column('subgroup') })).toEqual(layers === 3
      ? { rowspan: 0, colspan: 0 } : { rowspan: 1, colspan: 1 });
    expect(span({ rowIndex: 2, col: column('group') })).toEqual({ rowspan: 0, colspan: 0 });
    expect(span({ rowIndex: 3, col: column('subgroup') })).toEqual(layers === 3
      ? { rowspan: 0, colspan: 0 } : { rowspan: 1, colspan: 1 });
    if (layers === 3) expect(span({ rowIndex: 0, col: column('option') })).toEqual({ rowspan: 1, colspan: 1 });

    const columns = withSpecEditorCellStyles(fields.map(column), rows, span);
    function cellClass(colIndex: number, rowIndex: number) {
      const col = columns[colIndex];
      const classes = col.className;
      if (!Array.isArray(classes) || typeof classes.at(-1) !== 'function') throw new Error('缺少规格列样式');
      const classify = classes.at(-1) as (cell: { rowIndex: number; col: typeof col }) => string;
      return classify({ rowIndex, col });
    }
    expect(cellClass(0, 0)).toBe('spec-mixed-shared-cell');
    expect(cellClass(1, 0)).toBe('');
    expect(cellClass(1, 2)).toBe(layers === 3 ? 'spec-mixed-shared-cell' : '');
    expect(cellClass(2, 0)).toBe('');
  });

  it.each([2, 3])('%i 层同名规格各占一行，只有上级属性可合并', (count) => {
    const values = Array.from({ length: 2 }, () => fields.slice(0, count));
    expect(layeredCellSpan(values, 0, 0)).toEqual({ rowspan: 2, colspan: 1 });
    expect(layeredCellSpan(values, 0, count - 1)).toEqual({ rowspan: 1, colspan: 1 });
    expect(layeredCellSpan(values, 1, count - 1)).toEqual({ rowspan: 1, colspan: 1 });
  });

  it('单层展示按规格行排列', () => {
    const span = createSpecEditorCellSpan(rows, []);
    expect(span({ rowIndex: 0, col: column('group') })).toEqual({});
  });
});

describe('删除规格按原 SKU 关系保留展示', () => {
  const archived = { skuId: 400, dimensions: ['选项1', '10003'], removed: true, peerSkuIds: [300] };
  const originalPeer = { skuId: 300, dimensions: ['选项2', '10003'] };
  const firstGroupOtherSpec = { skuId: 290, dimensions: ['选项1', '10004'] };
  const freshDraft = { dimensions: ['选项1', '10003'] };
  const savedReplacement = { ...freshDraft, skuId: 250 };
  const savedOtherBranch = { skuId: 200, dimensions: ['选项3', '10003'] };

  it('原组还有规格时保留已删除行，同名新增各占一行', () => {
    const partial = [archived, originalPeer, firstGroupOtherSpec];
    expect(visibleSalesSpecRows(partial, (row) => row)).toEqual(partial);
    expect(visibleSalesSpecRows([...partial, freshDraft], (row) => row)).toEqual([...partial, freshDraft]);
    expect(visibleSalesSpecRows([...partial, savedReplacement], (row) => row)).toEqual([...partial, savedReplacement]);
  });

  it.each([1, 2])('分两次删除且只有选项 %i 的记录记着同组时，保留仍有同组的旧行', (earlierOption) => {
    const [earlier, later] = earlierOption === 1 ? [archived, originalPeer] : [originalPeer, archived];
    const pending = { ...earlier, removed: false, peerSkuIds: [later.skuId] };
    const deleted = { ...later, removed: true, peerSkuIds: [] };
    const activeOtherValue = { ...firstGroupOtherSpec, dimensions: [later.dimensions[0], '10004'] };
    const unrelatedSameName = { ...savedOtherBranch };
    const partial = [deleted, pending, activeOtherValue, unrelatedSameName];
    expect(visibleSalesSpecRows(partial, (row) => row)).toEqual(partial);
    expect(visibleSalesSpecRows([deleted, { ...pending, removed: true }, activeOtherValue, unrelatedSameName], (row) => row))
      .toEqual([activeOtherValue, unrelatedSameName]);
  });

  it.each([2, 3])('%i 层中没有有效子规格的第一层隐藏，其他第一层的同名规格仍显示', (depth) => {
    const dimensions = (group: string, value: string) => [group, ...(depth === 3 ? ['专属值'] : []), value];
    const firstRemoved = { ...archived, dimensions: dimensions('选项1', '10003') };
    const activePeer = { ...originalPeer, dimensions: dimensions('选项2', '10003') };
    const lastChild = { ...firstGroupOtherSpec, dimensions: dimensions('选项1', '10004') };
    const lastRemoved = { ...lastChild, removed: true };
    expect(visibleSalesSpecRows([firstRemoved, activePeer, lastChild], (row) => row))
      .toEqual([firstRemoved, activePeer, lastChild]);
    expect(visibleSalesSpecRows([firstRemoved, activePeer, lastRemoved], (row) => row)).toEqual([activePeer]);
  });

  it('整组删除后，同名草稿和不同分支的新 SKU 都不会带回旧行', () => {
    expect(visibleSalesSpecRows([archived, freshDraft], (row) => row)).toEqual([freshDraft]);
    expect(visibleSalesSpecRows([archived, savedOtherBranch], (row) => row)).toEqual([savedOtherBranch]);
    const removedPeer = { ...originalPeer, removed: true, peerSkuIds: [archived.skuId] };
    expect(visibleSalesSpecRows([archived, removedPeer, savedReplacement, savedOtherBranch], (row) => row))
      .toEqual([savedReplacement, savedOtherBranch]);
  });

  it('旧第一层删空后，同名第一层保存前后均不会带回旧行', () => {
    const deleted = { ...archived, firstGroupSkuIds: [firstGroupOtherSpec.skuId] };
    const originalChild = { ...firstGroupOtherSpec, removed: true, firstGroupSkuIds: [archived.skuId] };
    const newGroupDraft = { skuId: 'draft:1', dimensions: ['选项1', '10005'] };
    const sameNameDraft = { ...freshDraft, skuId: 'draft:2' };
    const newGroupSaved = { ...newGroupDraft, skuId: 500 };
    expect(visibleSalesSpecRows([deleted, originalPeer, firstGroupOtherSpec], (row) => row))
      .toEqual([deleted, originalPeer, firstGroupOtherSpec]);
    expect(visibleSalesSpecRows([deleted, originalPeer, originalChild, newGroupDraft, sameNameDraft], (row) => row))
      .toEqual([originalPeer, newGroupDraft, sameNameDraft]);
    expect(visibleSalesSpecRows([deleted, originalPeer, originalChild, newGroupSaved, savedReplacement], (row) => row))
      .toEqual([originalPeer, newGroupSaved, savedReplacement]);
  });

  it('仍有在用的同一 SKU 时只显示其有效行', () => {
    const restored = { ...savedReplacement, skuId: archived.skuId };
    expect(visibleSalesSpecRows([archived, originalPeer, restored], (row) => row)).toEqual([originalPeer, restored]);
  });

  it('层级重新排序后仍按删除时的属性匹配原组', () => {
    const removed = { ...archived, dimensions: ['10003', '选项1'], removalLeafIndex: 0 };
    const original = { ...originalPeer, dimensions: ['10003', '选项2'] };
    const newer = { ...savedOtherBranch, dimensions: ['10003', '选项3'] };
    expect(visibleSalesSpecRows([removed, original, newer], (row) => row)).toEqual([removed, original, newer]);
    expect(visibleSalesSpecRows([removed, newer], (row) => row)).toEqual([newer]);
  });

  it('有待确认的上游删除继续显示，且单层的本端已删除行隐藏', () => {
    const pending = { ...archived, removed: false };
    expect(visibleSalesSpecRows([pending, savedReplacement], (row) => row)).toEqual([pending, savedReplacement]);
    const oldSingle = { ...archived, dimensions: [] };
    expect(visibleSalesSpecRows([oldSingle, { ...savedReplacement, dimensions: [] }], (row) => row))
      .toEqual([{ ...savedReplacement, dimensions: [] }]);
  });
});

describe('持久分组编号', () => {
  const row = (skuId: number, group: string, leaf: string, leafId: string, removed = false) => ({
    skuId, dimensions: [group === 'original-1' ? '选项1' : '选项2', leaf],
    groupIds: [group, leafId], removed,
  });
  const old = row(1, 'original-2', '10061', 'original-10061', true);
  const peer = row(2, 'original-1', '10061', 'original-10061');
  const otherChild = row(3, 'original-2', '10062', 'original-10062');
  const newer = row(4, 'new-2', '10061', 'original-10061');

  it('keeps pending removals and excludes a handled original group after same-name recreation', () => {
    const pending = { ...old, removed: false };
    expect(visibleSalesSpecRows([pending, peer, newer], (item) => item)).toEqual([pending, peer, newer]);
    expect(visibleSalesSpecRows([old, peer, newer], (item) => item)).toEqual([peer, newer]);
    expect(visibleSalesSpecRows([old, peer, otherChild, newer], (item) => item)).toEqual([old, peer, otherChild, newer]);
  });

  it('requires an original peer even while the original first group is still active', () => {
    const differentLeaf = { ...newer, groupIds: ['new-2', 'new-10061'] };
    expect(visibleSalesSpecRows([old, otherChild, differentLeaf], (item) => item)).toEqual([otherChild, differentLeaf]);
  });

  it('orders same-name groups separately and only spans cells within one group', () => {
    const data = [old, newer, otherChild].map((item) => ({
      ...item, color: item.dimensions[0], size: item.dimensions[1],
      specGroupIds: { color: item.groupIds[0], size: item.groupIds[1] },
    }));
    const sorted = orderLayeredRows(data, [{ key: 'color', name: '颜色', values: ['选项2'] },
      { key: 'size', name: '尺寸', values: ['10061', '10062'] }]);
    expect(sorted.map((item) => item.skuId)).toEqual([1, 3, 4]);
    const span = createSpecEditorCellSpan(sorted, ['color', 'size']);
    expect(span({ rowIndex: 0, col: { colKey: 'color' } })).toMatchObject({ rowspan: 2 });
    expect(span({ rowIndex: 2, col: { colKey: 'color' } })).toMatchObject({ rowspan: 1 });
  });
});
