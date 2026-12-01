import { shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { categoryTree, type CenterCategory } from '@/services/storeSelectionCenter';
import type { Kind, Product } from '../bundleModel';
import { withMountedCategoryNames } from '../api';
import { defaultCatalogFilters, filterStoreProducts } from './catalogFilters';
import OrderProduct from './OrderProduct.vue';

function makeProduct(kind: Kind, categoryName?: string | null): Product {
  return {
    id: '1',
    displayId: '1',
    kind,
    name: '测试商品',
    sourceStatus: kind === '服务' ? '启用' : '已上架',
    categoryName,
    price: null,
  };
}

function categoryRow(product: Product) {
  const card = shallowMount(OrderProduct, {
    props: { product, twoLineTitle: true, secondary: 'store-category' },
    global: { stubs: { 't-tag': true } },
  });
  return card.find('.bo-meta');
}

describe.each(['成品现货', '配件'] as const)('%s 待选卡片', (kind) => {
  it.each(['', '　 \t', null, undefined])('分类名为 %j 时显示警告提示', (name) => {
    const row = categoryRow(makeProduct(kind, name));
    expect(row.text()).toBe('暂未设置门店分类');
    expect(row.classes()).toContain('bh-warning-text');
  });

  it('三级分类卡片只显示挂载节点，用上级分类仍可查到', () => {
    const type = kind === '成品现货' ? 'finished' : 'accessory';
    const categories: CenterCategory[] = [
      { type, id: 1, parentId: null, name: '椅子' },
      { type, id: 2, parentId: 1, name: '餐椅' },
      { type, id: 3, parentId: 2, name: '无扶手餐椅' },
      { type: type === 'finished' ? 'accessory' : 'finished', id: 3, parentId: null, name: '其他分类' },
    ];
    const product = { ...makeProduct(kind, '椅子 / 餐椅 / 无扶手餐椅'), storeCategoryId: 3 };
    const cards = withMountedCategoryNames([product], categories);
    const parent = categoryTree(categories, type)[0].children[0];
    expect(filterStoreProducts(cards, { ...defaultCatalogFilters(), category: parent })).toEqual(cards);
    expect(categoryRow(cards[0]).text()).toBe('无扶手餐椅');
  });

  it('直接挂载上级分类时，完整保留节点名称里的斜杠', () => {
    const type = kind === '成品现货' ? 'finished' : 'accessory';
    const categories: CenterCategory[] = [
      { type, id: 1, parentId: null, name: '桌 / 椅' },
      { type, id: 2, parentId: 1, name: '餐椅' },
    ];
    const product = { ...makeProduct(kind), storeCategoryId: 1 };
    expect(categoryRow(withMountedCategoryNames([product], categories)[0]).text()).toBe('桌 / 椅');
  });

  it('已设置的分类显示实际名称', () => {
    const row = categoryRow(makeProduct(kind, '桌椅'));
    expect(row.text()).toBe('桌椅');
    expect(row.classes()).not.toContain('bh-warning-text');
  });
});

it('服务卡片省略分类行', () => {
  expect(categoryRow(makeProduct('服务')).exists()).toBe(false);
});
