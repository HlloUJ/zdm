import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { Button, Form, FormItem, InputNumber } from 'tdesign-vue-next';
import { getLoginUser, setLoginUser } from '@/services/auth';
import { adminFeedback } from '@/components/foundation';
import GuidePriceSettings from './GuidePriceSettings.vue';

vi.mock('@/components/foundation', () => ({ adminFeedback: { actionSuccess: vi.fn(), error: vi.fn() } }));
const original = getLoginUser();
const response = (priceCoefficient: number) => Response.json({ code: 0, data: { priceCoefficient } });
let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  setLoginUser(original);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function render(permissions: string[], fetcher: typeof fetch) {
  vi.stubGlobal('fetch', fetcher);
  setLoginUser({
    ...original, roles: ['ADMIN'], clientCode: 'supply-chain',
    permissions: permissions.map(key => 'supply-chain.product-pricing.guide-price-setting.' + key),
  });
  const wrapper = mount(GuidePriceSettings, {
    global: {
      stubs: { AdminTopNav: true, AdminSideMenu: true },
      plugins: [Button, Form, FormItem, InputNumber],
    },
  });
  unmount = () => wrapper.unmount();
  await flushPromises();
  return wrapper;
}

describe('指导价设置 03', () => {
  it('没有查看权限时不读取指导价，也不显示表单', async () => {
    const fetcher = vi.fn(async () => response(2.5));
    const page = await render([], fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    expect(page.find('.choices').exists()).toBe(false);
    expect(page.find('input').exists()).toBe(false);
    expect(page.find('.save').exists()).toBe(false);
  });

  it('仅查看时三类指导价均可切换和试算，但无法编辑或保存', async () => {
    const fetcher = vi.fn(async () => response(2.5));
    const page = await render(['view'], fetcher);
    expect(fetcher).toHaveBeenCalledTimes(3);
    for (const type of ['finished', 'accessory', 'slab']) {
      expect(fetcher).toHaveBeenCalledWith('/api/admin/' + type + '-guide-price-setting', expect.anything());
    }
    const choices = page.findAll('.choices button');
    expect(choices).toHaveLength(3);
    for (const choice of choices) {
      await choice.trigger('click');
      expect(page.get('h2').text()).toBe(choice.get('.kind').text());
      expect(page.get('input').element.disabled).toBe(true);
      expect(page.find('.save').exists()).toBe(false);
      expect(page.get('.inline-example b').text()).toBe('¥250.00');
    }
  });

  it('试算不改变已保存值，跨类型返回的保存结果只更新原分类', async () => {
    let finish!: (value: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    const writes: unknown[] = [];
    const page = await render(['view', 'save'], async (url, init) => {
      if (init?.method === 'PUT') {
        writes.push([url, JSON.parse(String(init.body))]);
        return pending;
      }
      return response(String(url).includes('slab') ? 3 : 5);
    });
    const choices = page.findAll('.choices button');
    expect(choices.map(c => c.get('.kind').text())).toEqual(['成品指导价', '配件指导价', '大板指导价']);
    expect(page.findAll('.choices svg')).toHaveLength(3);
    await page.get('input').setValue('4.25');
    expect(page.get('.inline-example b').text()).toBe('¥425.00');
    expect(choices[0].get('.saved').text()).toBe('5.00');
    await page.get('.save').trigger('click');
    await vi.waitFor(() => expect(writes).toEqual([['/api/admin/finished-guide-price-setting', { priceCoefficient: 4.25 }]]));
    await choices[2].trigger('click');
    finish(response(4.25));
    await flushPromises();
    expect(adminFeedback.actionSuccess).toHaveBeenCalledWith({ action: '修改', target: '成品指导价设置' });
    expect(page.get('input').element.value).toBe('3.00');
    expect(page.get('.save').text()).toBe('确认保存');
    expect(choices[0].get('.saved').text()).toBe('4.25');
    await choices[0].trigger('click');
    expect(page.get('input').element.value).toBe('4.25');
  });

  it('读取失败不误用其他系数，重新加载后可以初始化空值', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response(2)).mockResolvedValueOnce(response(3))
      .mockRejectedValueOnce(new Error('读取失败')).mockResolvedValueOnce(Response.json({code:0,data:null}));
    const page = await render(['view', 'save'], fetcher);
    await page.findAll('.choices button')[2].trigger('click');
    expect(page.get('input').element.disabled).toBe(true);
    expect(page.get('.save').text()).toBe('重新加载');
    await page.get('.save').trigger('click');
    await flushPromises();
    expect(page.get('input').element.disabled).toBe(false);
    expect(page.get('input').element.value).toBe('');
    expect(page.get('.inline-example b').text()).toBe('—');
    expect(page.get('.save').text()).toBe('确认保存');
  });
});
