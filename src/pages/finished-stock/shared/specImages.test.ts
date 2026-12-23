import { mount } from '@vue/test-utils';
import { reactive, ref } from 'vue';
import { describe, expect, it } from 'vitest';
import SpecPicture from '../supply-chain/SpecPicture.vue';
import SpecThumbnail from './SpecThumbnail.vue';
import { createSpecEditorCellSpan } from './inlineRemovedSpecs';
import { useFinishedStockSpecDialog } from './useFinishedStockSpecDialog';
import { useFinishedStockSpecRows } from './finishedStockSpecRows';
import type { SingleSpecItem, SpecGroup, SpecMode, SpecRow } from './finishedStockPageModel';

function editor() {
  let id = 0;
  const specRows = ref<SpecRow[]>([]);
  const singleSpecs = ref<SingleSpecItem[]>([]);
  const specMode = ref<SpecMode>('single');
  const specGroups = reactive<SpecGroup[]>([
    { field: 'attribute_1', name: '款式', selected: false, withImage: false, values: [] },
    { field: 'attribute_2', name: '高度', selected: false, withImage: false, values: [] },
  ]);
  const { createBaseSpecRow } = useFinishedStockSpecRows(() => ++id, () => specMode.value, () => undefined, () => []);
  const dialog = useFinishedStockSpecDialog({
    specRows, singleSpecs, specMode, specGroups, createBaseSpecRow,
    lockSavedSpecs: ref(false), validatedSpecDraftIds: ref(new Set<number>()),
    onValidationFailed: () => { throw new Error('规格草稿校验失败'); },
    stageRemovedSpecs: () => undefined, specDialogVisible: ref(false), confirmedSpecMode: ref('single'),
    confirmedLayeredFields: ref([]), confirmedSpecDimensions: ref([]), confirmedImageField: ref(null),
    salesAttributeFields: ref([]), salesAttributeByKey: () => undefined,
    createSingleSpecItem: (text = '', imageUploaded = false) => ({ id: ++id, text, imageUploaded }),
    createSpecValue: (value = '', imageUploaded = false) => ({ id: ++id, value, imageUploaded }),
  });
  dialog.openSpecDialog();
  return { ...dialog, specMode, specGroups, specRows, singleSpecs };
}

const photo = { field: 'attribute_1', mediaId: 21, url: '/api/open/media/test' };
describe('销售规格图片', () => {
  it('单层排序时图片随规格移动，取消替换保留原图，确认删除才生效', () => {
    const dialog = editor();
    const items = dialog.singleSpecs.value;
    Object.assign(items[0]!, { text: '圆形', photo: { ...photo, field: 'specText' } });
    dialog.addSingleSpec();
    items[1]!.text = '方形';
    items.reverse();
    dialog.confirmCreateSpec();
    expect(dialog.specRows.value.map(row => row.specPhoto?.mediaId)).toEqual([undefined, 21]);
    dialog.openSpecDialog(true);
    dialog.singleSpecs.value[1]!.photo = { ...photo, field: 'specText', mediaId: 22 };
    dialog.closeSpecDialog();
    dialog.openSpecDialog(true);
    expect(dialog.singleSpecs.value[1]!.photo?.mediaId).toBe(21);
    dialog.singleSpecs.value[1]!.photo = undefined;
    dialog.confirmCreateSpec();
    expect(dialog.specRows.value.some(row => row.specPhoto)).toBe(false);
  });

  it('分层时仅选中的属性值共享图片，重排、增加组合和切换图片层后仍匹配', () => {
    const d = editor();
    d.specMode.value = 'layered';
    const [style, height] = d.specGroups;
    Object.assign(style!, { selected: true, withImage: true, values: [
      { id: 100, value: '圆形', imageUploaded: true, photo }, { id: 101, value: '方形', imageUploaded: false },
    ] });
    Object.assign(height!, { selected: true, values: [{ id: 102, value: '80', imageUploaded: false }] });
    d.confirmCreateSpec();
    d.openSpecDialog(true);
    expect(d.selectedImageGroup.value?.field).toBe('attribute_1');
    expect(style!.values.every((value) => !value.photo && !value.imageUploaded)).toBe(true);
    style!.values.reverse();
    height!.values.push({ id: 103, value: '90', imageUploaded: false });
    d.confirmCreateSpec();
    expect(d.specRows.value).toHaveLength(4);
    for (const row of d.specRows.value) {
      expect(row.specPhoto).toEqual(row.attribute_1 === '圆形' ? photo : undefined);
    }
    d.openSpecDialog(true);
    d.requestImageChange(style!, false);
    expect(d.imageRemovalVisible.value).toBe(true);
    d.cancelImageRemoval();
    expect(style!.withImage).toBe(true);
    d.requestImageChange(style!, false);
    d.confirmImageRemoval();
    expect(style!.withImage).toBe(false);
    expect(d.specRows.value.filter((row) => row.specPhoto)).toHaveLength(2);
    d.requestImageChange(height!, true);
    const value = height!.values[0]!;
    value.photo = { ...photo, field: 'attribute_2', mediaId: 22 };
    d.confirmCreateSpec();
    for (const row of d.specRows.value) {
      expect(row.specPhoto).toEqual(row.attribute_2 === value.value ? value.photo : undefined);
    }
  });

  it('同属性下不同 SKU 的图片在弹窗确认和排序时保留，主动统一上传后才覆盖', () => {
    const d = editor();
    d.specMode.value = 'layered';
    const [style, height] = d.specGroups;
    Object.assign(style!, { selected: true, withImage: true, values: [{ id: 100, value: '圆形', photo }] });
    Object.assign(height!, { selected: true, values: [{ id: 101, value: '80' }, { id: 102, value: '90' }] });
    d.confirmCreateSpec();
    d.specRows.value[1]!.specPhoto = undefined;
    d.openSpecDialog(true);
    expect(style!.values[0]!.photo).toBeUndefined();
    height!.values.reverse();
    d.confirmCreateSpec();
    expect(d.specRows.value.map(row => [row.attribute_2, row.specPhoto?.mediaId])).toEqual([['90', undefined], ['80', 21]]);
    d.openSpecDialog(true);
    style!.values[0]!.photo = { ...photo, mediaId: 22 };
    d.confirmCreateSpec();
    expect(d.specRows.value.map(row => row.specPhoto?.mediaId)).toEqual([22, 22]);
  });

  it('未上传或删除最后一张图片后，已确认的图片层保持勾选，取消勾选后清除', () => {
    const d = editor();
    d.specMode.value = 'layered';
    const [style, height] = d.specGroups;
    Object.assign(style!, { selected: true, values: [{ id: 101, value: '方形' }] });
    Object.assign(height!, { selected: true, withImage: true, values: [{ id: 102, value: '80' }] });
    d.confirmCreateSpec();
    d.openSpecDialog(true);
    expect(d.selectedImageGroup.value?.field).toBe('attribute_2');
    height!.values[0]!.photo = { ...photo, field: 'attribute_2' };
    d.confirmCreateSpec();
    d.specRows.value[0]!.specPhoto = undefined;
    d.openSpecDialog(true);
    expect(d.selectedImageGroup.value?.field).toBe('attribute_2');
    height!.withImage = false;
    d.confirmCreateSpec();
    d.openSpecDialog(true);
    expect(d.selectedImageGroup.value).toBeUndefined();
  });

  it('第二层只批量覆盖本次上传的值，清除草稿、取消和重置不影响原图', () => {
    const d = editor();
    d.specMode.value = 'layered';
    const [color, size] = d.specGroups;
    const image = (mediaId: number) => ({ field: 'attribute_2', mediaId });
    Object.assign(color!, { name: '颜色', selected: true, values: [{ id: 100, value: '胡桃色' }, { id: 101, value: '原木色' }] });
    Object.assign(size!, { name: '尺寸', selected: true, withImage: true, values: [
      { id: 102, value: '800', photo: image(1) }, { id: 103, value: '1000', photo: image(2) },
    ] });
    d.specGroups.push({ name: '款式', field: 'attribute_3', withImage: false, selected: true, values: [
      { id: 104, value: '单盆', imageUploaded: false }, { id: 105, value: '双盆', imageUploaded: false },
    ] });
    const ids = () => d.specRows.value.map((row) => row.specPhoto?.mediaId);
    d.confirmCreateSpec();
    expect(ids()).toEqual([1,1,2,2,1,1,2,2]);
    for (const [i, row] of d.specRows.value.entries()) {
      if (i >= 4) row.specPhoto = image(i < 6 ? 3 : 4);
    }
    d.openSpecDialog(true);
    expect(size!.values.map((value) => value.photo)).toEqual([undefined, undefined]);
    size!.values[0]!.photo = image(5);
    size!.values[1]!.photo = image(6);
    size!.values[1]!.photo = undefined;
    d.confirmCreateSpec();
    expect(ids()).toEqual([5,5,2,2,5,5,4,4]);
    d.openSpecDialog(true);
    d.addSpecValue('款式');
    d.specGroups[2]!.values[2]!.value = '台下盆';
    d.confirmCreateSpec();
    expect(ids()).toEqual([5,5,5,2,2,2,5,5,5,4,4,4]);
    d.openSpecDialog(true);
    expect(d.selectedImageGroup.value!.values.every(v => !v.photo)).toBe(true);
    d.requestImageChange(d.selectedImageGroup.value!, false);
    d.confirmImageRemoval();
    d.closeSpecDialog();
    expect(ids()).toEqual([5,5,5,2,2,2,5,5,5,4,4,4]);
    d.openSpecDialog(true);
    d.requestImageChange(d.selectedImageGroup.value!, false);
    d.confirmImageRemoval();
    d.resetSpecDialog();
    expect(d.selectedImageGroup.value?.field).toBe('attribute_2');
    d.requestImageChange(d.selectedImageGroup.value!, false);
    d.confirmImageRemoval();
    d.confirmCreateSpec();
    expect(d.specRows.value.every(row => !row.specPhoto)).toBe(true);
  });

  it('第三层一次填充全部同款，按组合各自维护，再打开不回填', () => {
    const d = editor();
    d.specMode.value = 'layered';
    d.specGroups.push({ field: 'attribute_3', name: '款式', selected: true, withImage: true, values: [] });
    d.specGroups.forEach((group,i) => {
      group.selected = true;
      group.values = ['甲','乙'].map((value,j) => ({id: 100+i*2+j, value, imageUploaded:false}));
    });
    const field = 'attribute_3';
    d.specGroups[2]!.values[0]!.photo = { field, mediaId: 7 };
    d.confirmCreateSpec();
    const ids = () => d.specRows.value.map(row => row.specPhoto?.mediaId);
    expect(ids()).toEqual([7,undefined,7,undefined,7,undefined,7,undefined]);
    d.specRows.value[0]!.specPhoto = { field, mediaId: 8 };
    d.openSpecDialog(true);
    expect(d.selectedImageGroup.value!.values[0]!.photo).toBeUndefined();
    d.confirmCreateSpec();
    expect(ids()).toEqual([8,undefined,7,undefined,7,undefined,7,undefined]);
    d.openSpecDialog(true);
    d.selectedImageGroup.value!.values[0]!.photo = { field, mediaId: 9 };
    d.confirmCreateSpec();
    expect(ids()).toEqual([9,undefined,9,undefined,9,undefined,9,undefined]);
  });

  it('已删除的规格保留禁用的空图片位置，启用后可操作', async () => {
    const wrapper = mount(SpecPicture, {
      props: { list: true, readonly: true, src: '', label: '圆形', upload: async () => {} },
      global: { stubs: { 't-loading': true, 't-popup': true } },
    });
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();
    expect(wrapper.find('input').exists()).toBe(false);
    await wrapper.setProps({ readonly: false });
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
    expect(wrapper.get('input').attributes('accept')).toBe('image/*');
    wrapper.unmount();
  });

  it('上传控件仅接收图片，已有图可预览、替换或删除', async () => {
    const files: File[] = [];
    const wrapper = mount(SpecPicture, {
      props: { src: '', label: '圆形', upload: async (file) => { files.push(file); } },
      global: { stubs: { 't-loading': true } },
    });
    const input = wrapper.get('input');
    expect(input.attributes('accept')).toBe('image/*');
    const file = new File(['image'], '圆形.png', { type: 'image/png' });
    Object.defineProperty(input.element, 'files', { value: [file] });
    await input.trigger('change');
    expect(files).toEqual([file]);
    await wrapper.setProps({ src: photo.url });
    await wrapper.get('.photo').trigger('click');
    expect(wrapper.emitted('preview')).toHaveLength(1);
    await wrapper.get('.picture').trigger('mouseenter');
    expect(wrapper.get('.actions button').text()).toBe('替换');
    await wrapper.get('.actions button:last-child').trigger('click');
    expect(wrapper.emitted('remove')).toHaveLength(1);
    wrapper.unmount();
  });

  it('可编辑图片列按上级组合合并，只读表格保留图片差异，已删除规格独立只读', () => {
    const row = { attribute_1: '圆形', attribute_2: '80', specPhoto: photo };
    const rows = [row, { ...row, specPhoto: { ...photo, mediaId: 22 } }, { ...row, specPhoto: undefined }];
    const fields = ['attribute_1', 'attribute_2', 'attribute_3'];
    const first = { rowIndex: 0, col: { colKey: 'attribute_1' } };
    expect(createSpecEditorCellSpan(rows, fields)(first).rowspan).toBe(1);
    expect(createSpecEditorCellSpan(rows, fields)({ rowIndex: 0, col: { colKey: 'attribute_2' } }).rowspan).toBe(3);
    expect(createSpecEditorCellSpan([row, row], fields)(first).rowspan).toBe(2);
    expect(createSpecEditorCellSpan([row, row], fields, 'attribute_1')(first).rowspan).toBe(2);
    expect(createSpecEditorCellSpan(rows, fields, 'attribute_1')(first).rowspan).toBe(3);
    expect(createSpecEditorCellSpan([row, { ...row, removedSpec: {} }], fields, 'attribute_1')(first).rowspan).toBe(1);
    const grid = ['胡桃色', '原木色'].flatMap((color) => ['800', '1000'].flatMap((size) =>
      ['单盆', '双盆'].map((style) => ({ attribute_1: color, attribute_2: size, attribute_3: style }))));
    for (const [level, field] of fields.entries()) {
      const span = createSpecEditorCellSpan(grid, fields, field);
      const sizes = grid.map((_, rowIndex) => span({ rowIndex, col: { colKey: field } }).rowspan).filter(Boolean);
      expect(sizes).toEqual(Array(2 ** (level + 1)).fill(4 >> level));
    }
  });

  it('只在对应列展示缩略图，点击打开该图，其他列和无图规格不占位', async () => {
    const wrapper = mount(SpecThumbnail, {
      props: { field: 'attribute_2', label: '圆形', image: photo },
      global: { stubs: { AdminMediaPreviewDialog: { template: '<aside><slot /></aside>' } } },
    });
    expect(wrapper.find('button').exists()).toBe(false);
    await wrapper.setProps({ field: photo.field });
    expect(wrapper.get('button img').attributes('src')).toBe(photo.url);
    await wrapper.get('button').trigger('click');
    expect(wrapper.get('aside img').attributes('src')).toBe(photo.url);
    await wrapper.setProps({ image: null });
    expect(wrapper.find('img').exists()).toBe(false);
    wrapper.unmount();
  });
});
