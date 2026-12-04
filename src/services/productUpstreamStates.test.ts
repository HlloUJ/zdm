import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Tag, Space } from 'tdesign-vue-next';
import ProductUpstreamTags from '@/pages/finished-stock/shared/ProductUpstreamTags.vue';
import { labeledProductIds, upstreamStateText, type ProductUpstreamState } from './productUpstreamStates';

describe('商品来源标签', () => {
  it.each([['supply-chain', '供应链'], ['admin', '运营']] as const)('按来源 %s 显示四种状态', (source, name) => {
    const states = ['selling', 'warehouse', 'recycle', 'purged'] as const;
    expect(states.map(state => upstreamStateText({ source, state }))).toEqual([
      name + '已上架该商品', '该商品已被' + name + '放入仓库', '该商品已被' + name + '放入回收站', '该商品已被' + name + '彻底删除',
    ]);
  });

  it('只为有来源的商品创建标签行，两个来源使用各自的文案和警告样式', () => {
    const states: ProductUpstreamState[] = [{ source: 'supply-chain', state: 'warehouse' }, { source: 'admin', state: 'recycle' }];
    expect(labeledProductIds([{ id: 1 }, { id: 2, upstreamStates: [] }, { id: 3, upstreamStates: states }])).toEqual([3]);
    const wrapper = mount(ProductUpstreamTags, { props: { states, offset: 52 }, global: { components: { TTag: Tag, TSpace: Space } } });
    const tags = wrapper.findAllComponents(Tag);
    expect(tags.map(tag => tag.text())).toEqual(['该商品已被供应链放入仓库', '该商品已被运营放入回收站']);
    expect(tags.map(tag => tag.props('theme'))).toEqual(['warning', 'warning']);
    expect(tags.map(tag => tag.props('variant'))).toEqual(['light', 'dark']);
    expect(wrapper.attributes('style')).toContain('52px');
  });
});
