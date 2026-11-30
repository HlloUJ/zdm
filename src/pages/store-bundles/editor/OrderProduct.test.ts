import { shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { Kind, Product } from '../bundleModel';
import OrderProduct from './OrderProduct.vue';

function categoryRow(kind: Kind, categoryName?: string | null) {
  const product: Product = {
    id: '1',
    displayId: '1',
    kind,
    name: '测试商品',
    sourceStatus: kind === '服务' ? '启用' : '已上架',
    categoryName,
    price: null,
  };
  const card = shallowMount(OrderProduct, {
    props: { product, twoLineTitle: true, secondary: 'store-category' },
    global: { stubs: { 't-tag': true } },
  });
  return card.find('.bo-meta');
}

describe.each(['成品现货', '配件'] as const)('%s 待选卡片', (kind) => {
  it.each(['', '　 \t', null, undefined])('分类名为 %j 时显示警告提示', (name) => {
    const row = categoryRow(kind, name);
    expect(row.text()).toBe('暂未设置门店分类');
    expect(row.classes()).toContain('bh-warning-text');
  });

  it('已设置的分类显示实际名称', () => {
    const row = categoryRow(kind, '桌椅');
    expect(row.text()).toBe('桌椅');
    expect(row.classes()).not.toContain('bh-warning-text');
  });
});

it('服务卡片省略分类行', () => {
  expect(categoryRow('服务').exists()).toBe(false);
});
