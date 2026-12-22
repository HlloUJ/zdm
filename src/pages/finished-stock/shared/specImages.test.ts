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
    style!.values.reverse();
    height!.values.push({ id: 103, value: '90', imageUploaded: false });
    d.confirmCreateSpec();
    expect(d.specRows.value).toHaveLength(4);
    for (const row of d.specRows.value) {
      expect(row.specPhoto).toEqual(row.attribute_1 === '圆形' ? photo : undefined);
    }
    d.openSpecDialog(true);
    style!.withImage = false;
    height!.withImage = true;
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

  it('独立上传只拆分目标列，只读表格根据图片差异决定是否合并同名规格', () => {
    const row = { attribute_1: '圆形', attribute_2: '80', specPhoto: photo };
    const rows = [row, { ...row, specPhoto: { ...photo, mediaId: 22 } }, { ...row, specPhoto: undefined }];
    const fields = ['attribute_1', 'attribute_2', 'attribute_3'];
    const first = { rowIndex: 0, col: { colKey: 'attribute_1' } };
    expect(createSpecEditorCellSpan(rows, fields)(first).rowspan).toBe(1);
    expect(createSpecEditorCellSpan(rows, fields)({ rowIndex: 0, col: { colKey: 'attribute_2' } }).rowspan).toBe(3);
    expect(createSpecEditorCellSpan([row, row], fields)(first).rowspan).toBe(2);
    expect(createSpecEditorCellSpan([row, row], fields, 'attribute_1')(first).rowspan).toBe(1);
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
