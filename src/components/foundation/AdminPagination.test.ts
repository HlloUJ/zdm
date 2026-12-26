import { mount } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { describe, expect, it } from 'vitest';
import AdminPagination from './AdminPagination.vue';

const Pagination = defineComponent({ emits: ['change'], render: () => null });

describe('公共分页', () => {
  it.each([
    { previous: 2, from: 10, to: 50, current: 2, expected: 1 },
    { previous: 6, from: 10, to: 50, current: 2, expected: 1 },
    { previous: 2, from: 50, to: 10, current: 2, expected: 1 },
    { previous: 2, from: 10, to: 10, current: 3, expected: 3 },
    { previous: 2, from: 10, to: 10, current: 2, expected: 2 },
  ])('第 $previous 页从 $from 切到 $to 条，组件传入第 $current 页时统一返回第 $expected 页', ({
    previous, from, to, current, expected,
  }) => {
    const wrapper = mount(AdminPagination, {
      props: { current: previous, pageSize: from, total: 56 },
      global: { stubs: { 't-pagination': Pagination } },
    });
    const info = Object.freeze({ previous, current, pageSize: to });
    wrapper.getComponent(Pagination).vm.$emit('change', info);
    expect(wrapper.emitted('update:current')).toEqual([[expected]]);
    expect(wrapper.emitted('update:pageSize')).toEqual([[to]]);
    expect(wrapper.emitted('change')).toEqual([[{ previous, current: expected, pageSize: to }]]);
    wrapper.unmount();
  });
});
