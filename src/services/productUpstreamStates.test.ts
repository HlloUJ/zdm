import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { Tag, Space } from 'tdesign-vue-next';
import ProductUpstreamTags from '@/pages/finished-stock/shared/ProductUpstreamTags.vue';
import { upstreamStateText, type ProductUpstreamState } from './productUpstreamStates';

describe('商品来源标签', () => {
  it.each([['supply-chain', '供应链'], ['admin', '运营']] as const)('按来源 %s 显示四种状态', (source, name) => {
    const states = ['selling', 'warehouse', 'recycle', 'purged'] as const;
    expect(states.map(state => upstreamStateText({ source, state }))).toEqual([
      name + '已上架该商品', '该商品已被' + name + '放入仓库', '该商品已被' + name + '放入回收站', '该商品已被' + name + '彻底删除',
    ]);
  });

  it('彻底删除使用实心危险色，回收站仍使用警告色', () => {
    const states: ProductUpstreamState[] = [{ source: 'supply-chain', state: 'purged' }, { source: 'admin', state: 'recycle' }];
    const wrapper = mount(ProductUpstreamTags, { props: { states }, global: { components: { TTag: Tag, TSpace: Space } } });
    const tags = wrapper.findAllComponents(Tag);
    expect(tags.map(tag => tag.text())).toEqual(['该商品已被供应链彻底删除', '该商品已被运营放入回收站']);
    expect(tags.map(tag => tag.props('theme'))).toEqual(['danger', 'warning']);
    expect(tags.map(tag => tag.props('variant'))).toEqual(['dark', 'dark']);
    expect(wrapper.getComponent(Space).props('direction')).toBe('horizontal');
  });
});
