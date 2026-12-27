import { mount } from '@vue/test-utils';
import { Input, InputNumber } from 'tdesign-vue-next';
import { nextTick } from 'vue';
import { describe, expect, it, vi } from 'vitest';
import DecimalInput from '@/components/DecimalInput.vue';
import { pricePaste } from '@/utils/pricePaste';
import SpecPriceInput from '../management/components/SpecPriceInput.vue';
import SheetCell from './SheetCell.vue';
import SlabCell from '@/pages/slab/pricing/SheetCell.vue';

function paste(target: Element, text: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
  target.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

const cellProps = {
  row: 0, column: 0, rows: 1, columns: 1, value: '123.45', label: '成本价', hint: '请输入成本价', dirty: false,
};
const badValues = [' ', '　', '1 2.345', '2 . 3 . 4', '- 1', '1x 2', '.', '1\t2', '3\n4', '12,34', '1000000000'];

describe('成本价与商品定价单元格', () => {
  it.each([SheetCell, SlabCell])('拦截手输空格，无效粘贴保留选区、原值且不触发写入', async Cell => {
    const wrapper = mount(Cell, { props: cellProps, attachTo: document.body });
    const cell = wrapper.element as HTMLElement;
    cell.focus();
    window.getSelection()!.selectAllChildren(cell);
    for (const space of [' ', '　']) {
      const key = new KeyboardEvent('keydown', { key: space, cancelable: true });
      const input = new InputEvent('beforeinput', { data: space, inputType: 'insertText', cancelable: true });
      cell.dispatchEvent(key);
      cell.dispatchEvent(input);
      expect(key.defaultPrevented && input.defaultPrevented).toBe(true);
    }
    for (const text of badValues) paste(cell, text);
    expect(window.getSelection()?.toString()).toBe('123.45');
    cell.textContent = '123.45\u00a0';
    await wrapper.trigger('input');
    expect(cell.textContent).toBe('123.45');
    expect(wrapper.emitted('write')).toBeUndefined();
    window.getSelection()!.selectAllChildren(cell);
    paste(cell, ' 1,2　34. 5 ');
    expect(cell.textContent).toBe('1234.5');
    expect(wrapper.emitted('write')).toEqual([['1234.50']]);
    wrapper.unmount();
  });

  it('只替换所选部分，按拼接后的值校验并保留插入点', () => {
    const acceptPaste = vi.fn((value: string) => Number(value) < 200);
    const wrapper = mount(SheetCell, { props: { ...cellProps, acceptPaste }, attachTo: document.body });
    const cell = wrapper.element as HTMLElement;
    cell.focus();
    const selection = window.getSelection()!;
    selection.setBaseAndExtent(cell.firstChild!, 0, cell.firstChild!, 2);
    paste(cell, '2 0');
    expect(acceptPaste).toHaveBeenCalledWith('203.45');
    expect(selection.toString()).toBe('12');
    paste(cell, '1　9');
    expect(cell.textContent).toBe('193.45');
    expect(selection.anchorOffset).toBe(2);
    expect(wrapper.emitted('write')).toEqual([['193.45']]);
    wrapper.unmount();
  });
});

const global = { components: { 't-input': Input, 't-input-number': InputNumber } };
describe('价格与系数表单', () => {
  it('规格价格编辑在发出联动事件前校验，普通小数输入沿用原规则', async () => {
    const wrapper = mount(SpecPriceInput, {
      props: { label: '系数', modelValue: '1.50', placeholder: '请输入系数', submitted: false },
      attrs: { 'paste-rule': pricePaste.rate }, global, attachTo: document.body,
    });
    const input = wrapper.get('input').element;
    input.focus();
    input.select();
    for (const text of [...badValues, '1 000']) paste(input, text);
    expect(input.value).toBe('1.50');
    expect(wrapper.emitted('change')).toBeUndefined();
    paste(input, '2 .　35');
    await nextTick();
    expect(input.value).toBe('2.35');
    expect(wrapper.emitted('change')).toEqual([['2.35']]);
    wrapper.unmount();

    const other = mount(DecimalInput, { props: { modelValue: 5, plain: true }, global });
    const normal = other.get('input').element;
    normal.select();
    paste(normal, '1 2');
    expect(other.emitted('change')).toBeUndefined();
    other.unmount();
  });

  it.each([
    [pricePaste.guideSetting, '0.99', '1.00'],
    [pricePaste.rate, '1000', '0.00'],
    [pricePaste.positiveRate, '0', '999.99'],
    [pricePaste.positiveAmount, '0', '0.01'],
    [pricePaste.amount, '10000000000', '9999999999.99'],
  ] as const)('遵守字段取值范围', (pasteRule, rejected, accepted) => {
    const wrapper = mount(DecimalInput, { props: { modelValue: 5, plain: true, pasteRule }, global });
    const input = wrapper.get('input').element;
    input.select();
    paste(input, rejected);
    expect(input.value).toBe('5.00');
    expect(wrapper.emitted('change')).toBeUndefined();
    paste(input, accepted.split('').join(' '));
    expect(wrapper.emitted('update:modelValue')).toEqual([[Number(accepted)]]);
    wrapper.unmount();
  });
});
