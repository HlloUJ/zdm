import { expect, test, type Locator, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';

async function checkPositiveQuantity(amount: Locator) {
  await amount.pressSequentially('0-+a.');
  await expect(amount).toHaveValue('');
  await amount.pressSequentially('1e+0');
  await expect(amount).toHaveValue('10');
  await amount.clear();
  await amount.fill('3');
  for (const value of ['0', '01', '-1', '+1', '1.5', '1e3', '2件', '1\n2', 'abc']) {
    const rejected = await amount.evaluate((element, text) => {
      (element as HTMLInputElement).select();
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      return !element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
    }, value);
    expect(rejected).toBe(true);
    await expect(amount).toHaveValue('3');
    if (value.includes('\n')) continue;
    await amount.fill(value);
    await expect(amount).toHaveValue('3');
  }
  await amount.clear();
}

async function openInventory(page: Page, kind: 'finished' | 'accessory',
  { unpaid = false, first = false, paged = false, mixedReceipt = false } = {}) {
  await page.addInitScript(() => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      id: 1, name: '测试员工', clientCode: 'supply-chain', roles: ['OPERATOR'], permissions: ['all'], dataPermission: 'all',
    }));
  });
  await installAdminApiMocks(page);
  const sites = ['中心仓', '周转仓'].map((name, index) => ({
    name, ref: 'warehouse:' + (index + 1), place: '装点猫仓库', custodian: '', address: '泉州市', contact: '', phone: '',
  }));
  const writes: unknown[] = [];
  const balances = (first ? [] : sites).map((site, index) => ({
    id: index + 1, skuId: 101, site, provider: unpaid && !index ? '测试工厂' : '',
    providerKey: unpaid && !index ? 'supplier:1' : '', quantity: index ? 2 : 8, locked: index ? 0 : 2,
  }));
  const more = [
    { ...sites[0],ref:'warehouse:3',name:'备货仓',address:'' },
    { ...sites[0],ref:'store:1',place:'装点猫门店',name:'合伙门店',custodian:'tenant:1' },
    { ...sites[0],ref:'store:2',place:'供应商',name:'成品仓',custodian:'tenant:2' },
    { ...sites[0],ref:'supplier-warehouse:1',place:'供应商',name:'测试一库',custodian:'supplier:1' },
    { ...sites[0],ref:'supplier-warehouse:2',place:'供应商',name:'测试二库',custodian:'supplier:1' },
  ]
  const catalog = [...sites,...more]
  const snapshot = {
    products: { records: [{ id: 101, productId: 55, name: '测试商品', label: '白', photo: null, revision: 7 }], total: 1, page: 1 },
    photos: {}, balances, directory: { sites:catalog, parties: [{key:'supplier:1',name:'测试工厂',type:'供应商'},
      {key:'tenant:1',name:'合伙公司',type:'城市合伙人门店'}, {key:'tenant:2',name:'工艺公司',type:'成品现货供应商'}] },
    holds: first ? [] : [{ balanceId: 1, number: 'XS000001', store: '泉州旗舰店', responsible: '林晓', phone: '100 0000 0000', quantity: 2 }],
  };
  await page.route('**/api/admin/supply-inventory/' + kind + '**', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (paged && url.pathname.endsWith('/' + kind)) {
      const keyword = url.searchParams.get('keyword');
      const current = Number(url.searchParams.get('page'));
      const product = snapshot.products.records[0];
      const extra = { ...product, name: '石桌', productId: 66, id: 111 };
      const hits = keyword ? [extra].filter(row => [row.name, row.productId, row.id].some(v => String(v).includes(keyword)))
        : [...Array.from({ length: 10 }, (_, i) => ({ ...product, id: product.id + i })), extra];
      const products = { records: hits.slice((current - 1) * 10, current * 10), total: hits.length, page: current };
      return route.fulfill({ json: { code: 0, data: { ...snapshot, products } } });
    }
    if (request.url().includes('/history?')) {
      if (mixedReceipt) return route.fulfill({ json: { code: 0, data: { total: 1, page: 1, records: [{
        id: 9, action: '入库', warehouse: '中心仓', before: 0, after: 20, provider: '测试工厂',
        receiptPurchasedQuantity: 10, target: null, note: '已预留', operator: '林晓', time: 1700000000000,
      }] } } });
      return route.fulfill({ json: { code: 0, data: { total: 1, page: 1, records: [{
        id: 8, action: '购买变更', warehouse: '中心仓', before: 8, after: 8, provider: '测试工厂',
        purchaseQuantity: 8, purchasedBefore: !unpaid, target: null, note: '整批预留', operator: '林晓', time: 1700000000000,
      }] } } });
    }
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      writes.push(body);
      for (const line of body.lines) {
        if (line.siteRef && !balances.some(b => b.site.ref === line.siteRef)) {
          const site = catalog.find(item => item.ref === line.siteRef)!;
          balances.push({ id: balances.length + 1, skuId: 101, site, provider: '', providerKey: '', quantity: 0, locked: 0 });
        }
        const balance = balances.find(b => line.balanceId ? b.id === line.balanceId : b.site.ref === line.siteRef)!;
        if (body.action === '购买变更') {
          balance.providerKey = line.providerKey;
          balance.provider = line.providerKey ? '测试工厂' : '';
          continue;
        }
        if (body.action === '出库' || body.action === '调拨') {
          balance.quantity -= line.quantity;
          if (body.action === '调拨') balances.find(b => b.site.ref === line.siteRef)!.quantity += line.quantity;
          continue;
        }
        balance.quantity = body.action === '盘点' ? line.quantity : balance.quantity + line.quantity;
      }
      const total = balances.reduce((sum, b) => sum + b.quantity, 0);
      return route.fulfill({ json: { code: 0, data: { total, available: total - (first ? 0 : 2) } } });
    }
    return route.fulfill({ json: { code: 0, data: snapshot } });
  });
  await page.goto('/supply-chain/' + (kind === 'finished' ? 'finished-stock' : kind) + '-inventory');
  await expect(page.locator('[data-total="101"]')).toHaveText(first ? '0' : '10');
  await expect(page.locator('[data-available="101"]')).toHaveText(first ? '0' : '8');
  return writes;
}

for (const kind of ['finished', 'accessory'] as const) {
  test(kind + ' 列表按名称和两种 ID 即时查询，回到第一页并支持清除', async ({ page }) => {
    await openInventory(page, kind, { paged: true });
    const main = page.locator('main.stock-page');
    const input = main.getByPlaceholder('请输入商品名称/商品ID/规格ID');
    await expect(main.getByRole('button', { name: /查询|重置/ })).toHaveCount(0);
    await main.locator('.t-pagination__number').getByText('2', { exact: true }).click();
    await expect(main.locator('[data-total="101"]')).toHaveCount(0);
    await expect(main.locator('[data-total="111"]')).toBeVisible();
    for (const keyword of ['石桌', '66', '111']) {
      const sent = page.waitForRequest(request => {
        const url = new URL(request.url());
        return url.pathname.endsWith('/supply-inventory/' + kind) && url.searchParams.get('keyword') === keyword;
      });
      await input.fill(' ' + keyword + ' ');
      expect(new URL((await sent).url()).searchParams.get('page')).toBe('1');
      await expect(main.locator('[data-total="111"]')).toBeVisible();
      await expect(main.locator('.t-pagination__number.t-is-current')).toHaveText('1');
    }
    await input.fill('无此商品');
    await expect(main.getByText('没有找到对应商品')).toBeVisible();
    await input.hover();
    await main.locator('.t-input__suffix-clear').click();
    await expect(input).toHaveValue('');
    await expect(main.locator('[data-total="101"]')).toBeVisible();
  });

  test(kind + ' 同一地点混合入库只显示一条记录，保留两种购买数量和一份备注', async ({ page }) => {
    await openInventory(page, kind, { mixedReceipt: true });
    await page.locator('[data-detail="101"]').click();
    await page.locator('[data-section="history"]').click();
    await expect(page.locator('[data-change]')).toHaveCount(1);
    await expect(page.locator('[data-warehouse]')).toHaveText('中心仓');
    await expect(page.getByText('供货方 · 测试工厂', { exact: true })).toBeVisible();
    await expect(page.locator('[data-purchase-flow] [data-purchase-status]')).toHaveText(['已购买', '未购买']);
    await expect(page.locator('[data-receipt-quantity]')).toHaveText(['10', '10']);
    await expect(page.locator('[data-delta]')).toHaveText('+20');
    await expect(page.locator('[data-stock-flow] span')).toHaveText(['0', '20']);
    await expect(page.locator('[data-change-note]')).toHaveText(['备注：已预留']);
  });

  test(kind + ' 无库存时隐藏空分类，首次从分栏新增地点并在保存后显示有货地点', async ({ page }) => {
    const writes = await openInventory(page, kind, { first: true });
    const detail = page.locator('[data-detail="101"]');
    const locations = page.getByRole('navigation', { name: '按存放位置查看库存' });
    await detail.click();
    await expect(page.getByText('该规格暂无库存')).toBeVisible();
    await expect(locations).toHaveCount(0);
    await page.locator('[data-back-to-list]').click();
    await page.locator('[data-actions="101"]').getByText('入库').click();
    const dialog = page.locator('.split-dialog');
    const save = dialog.getByRole('button', { name: '确认保存' });
    const picker = page.locator('.target-dialog');
    await expect(picker.getByText('选择存储地点', { exact:true })).toBeVisible();
    await expect(picker.getByRole('button', {name:'确认选择'})).toBeDisabled();
    await expect(dialog.locator('[data-qty]')).toHaveCount(0);
    await picker.getByRole('button', { name: '取消' }).click();
    await expect(picker).toHaveCount(0);
    expect(writes).toEqual([]);
    await page.locator('[data-actions="101"]').getByText('入库').click();
    async function addSite(name: string) {
      await picker.getByRole('tab', {name:'平台仓库'}).click();
      await picker.locator('[data-site="'+name+'"] button').click();
      await picker.getByRole('button', { name: '确认选择' }).click();
      await expect(dialog.locator('[data-active-site]')).toHaveAttribute('data-active-site', name);
    }
    await addSite('周转仓');
    await dialog.locator('[data-qty="paid"] input').fill('7');
    await dialog.locator('[data-remove-site]').click();
    await expect(picker).toBeVisible();
    await expect(picker.getByRole('button', {name:'确认选择'})).toBeDisabled();
    expect(writes).toEqual([]);
    await addSite('中心仓');
    await dialog.locator('[data-qty="paid"] input').fill('3');
    await expect(dialog.locator('[data-after]')).toHaveText('3');
    await save.click();
    await expect(page.locator('[data-total="101"]')).toHaveText('3');
    expect(writes).toEqual([{ revision: 7, action: '入库', lines: [
      { siteRef: 'warehouse:1', purchased: true, providerKey: '', quantity: 3, note: '' },
    ] }]);
    await detail.click();
    await expect(locations.locator('[data-group]')).toHaveCount(1);
    await expect(locations.locator('[data-group="装点猫仓库"]')).toContainText('1 处 · 1 条明细');
    await expect(page.locator('[data-card="中心仓"]')).toBeVisible();
  });
}

test('多地点入库逐处校验备注和数量，合并提交后刷新库存', async ({ page }) => {
  const writes = await openInventory(page, 'finished');
  await page.locator('[data-actions="101"]').getByText('入库').click();
  await checkPositiveQuantity(page.locator('[data-qty="paid"] input'));
  await checkPositiveQuantity(page.locator('[data-qty="unpaid"] input'));
  await page.locator('[data-active-site="中心仓"] textarea').fill('分开包装');
  await expect(page.locator('[data-location="中心仓"]')).toContainText('待填入库数量');
  await page.locator('[data-location="周转仓"]').click();
  await page.locator('[data-qty="paid"] input').fill('4');
  const save = page.getByRole('button', { name: '确认保存', exact: true });
  await expect(save).toBeDisabled();
  await page.locator('[data-location="中心仓"]').click();
  await expect(page.locator('[data-active-site="中心仓"]')).toContainText('请至少填写一项入库数量');
  expect(writes).toEqual([]);
  await page.locator('[data-qty="paid"] input').fill('3');
  await expect(page.locator('[data-site-after]')).toHaveText('11');
  await expect(page.locator('[data-after]')).toHaveText('17');
  await save.click();
  await expect(page.locator('[data-total="101"]')).toHaveText('17');
  expect(writes).toEqual([{ revision: 7, action: '入库', lines: [
    { siteRef: 'warehouse:1', purchased: true, providerKey: '', quantity: 3, note: '分开包装' },
    { siteRef: 'warehouse:2', purchased: true, providerKey: '', quantity: 4, note: '' },
  ] }]);
});

test('配件详情入库拒绝非法键入和粘贴，清空不能保存，允许正整数', async ({ page }) => {
  const writes = await openInventory(page, 'accessory');
  await page.locator('[data-detail="101"]').click();
  await page.locator('[data-inbound="中心仓"]').click();
  const dialog = page.locator('.receipt-dialog');
  const amount = dialog.getByPlaceholder('请输入入库数量');
  await checkPositiveQuantity(amount);
  const confirm = dialog.getByRole('button', { name: '确认保存', exact: true });
  await confirm.click();
  await expect(dialog.getByText('请输入入库数量', { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
  await amount.pressSequentially('10');
  await confirm.click();
  await expect(page.locator('[data-balance="total"]')).toHaveText('20');
  expect(writes).toEqual([{ revision: 7, action: '入库', lines: [
    { siteRef: 'warehouse:1', purchased: true, providerKey: '', quantity: 10, note: '' },
  ] }]);
});

test('配件详情按实际数量盘点，缺货警告不阻止提交，保留锁定订单', async ({ page }) => {
  const writes = await openInventory(page, 'accessory');
  await page.locator('[data-detail="101"]').click();
  await expect(page.locator('[data-card="中心仓"]')).toBeVisible();
  await expect(page.locator('[data-overview]').getByText('购买变更')).toHaveCount(0);
  await page.locator('[data-stocktake="中心仓"]').click();
  await page.locator('input[aria-label="实盘数量"]').fill('1');
  await expect(page.locator('#count-shortage')).toContainText('订单还缺 1');
  await page.getByRole('button', { name: '确认盘点' }).click();
  await expect(page.locator('[data-balance="total"]')).toHaveText('3');
  await expect(page.locator('[data-balance="held"]')).toHaveText('2');
  expect(writes).toEqual([{ revision: 7, action: '盘点', lines: [{ balanceId: 1, quantity: 1, note: '' }] }]);
  await page.locator('[data-section="orders"]').click();
  await expect(page.getByText('订单门店', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('泉州旗舰店', { exact: true }).first()).toBeVisible();
});

for (const [kind, wasPaid] of [['finished', false], ['accessory', true]] as const) {
  test(kind + ' 购买变更按明细总数校验，保留锁定和地点合计', async ({ page }) => {
    const writes = await openInventory(page, kind, { unpaid: !wasPaid });
    await page.locator('[data-detail="101"]').click();
    await expect(page.locator('[data-overview]').getByText('购买变更')).toHaveCount(0);
    await page.locator('[data-convert="中心仓"]').click();
    const dialog = page.locator('.purchase-dialog');
    await expect(dialog.locator('.balance-state')).toContainText(wasPaid ? '已购买' : '未购买');
    await expect(dialog.locator('.stock-counts dd')).toHaveText(['8', '2', '6']);
    const amount = dialog.getByPlaceholder('请输入变更数量');
    const confirm = dialog.getByRole('button', { name: '确认保存', exact: true });
    await expect(dialog.locator('.limit')).toHaveText('/8（可变更数）');
    await checkPositiveQuantity(amount);
    await confirm.click();
    await expect(dialog.getByText('请输入变更数量', { exact: true })).toBeVisible();
    expect(writes).toEqual([]);
    await amount.fill('9');
    await expect(dialog.getByText('本次最多可变更 8')).toBeVisible();
    await expect(confirm).toBeDisabled();
    await amount.fill('8');
    if (wasPaid) {
      await expect(dialog.locator('#reservation-notice')).toContainText('请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。');
      await confirm.click();
      await expect(dialog.locator('.provider-feedback .error')).toHaveText('请选择供应商');
      expect(writes).toEqual([]);
      await dialog.locator('[data-provider] input').first().click();
      await expect(page.locator('[data-directories]:visible')).toContainText('租户');
      await page.locator('.organisation-row:visible').filter({ hasText: '测试工厂' }).click();
    } else {
      await expect(dialog.locator('[data-provider], #reservation-notice')).toHaveCount(0);
    }
    await dialog.locator('textarea').fill('整批预留');
    await confirm.click();
    await expect(dialog).toHaveCount(0);
    expect(writes).toEqual([{ revision: 7, action: '购买变更', lines: [
      { balanceId: 1, quantity: 8, note: '整批预留', providerKey: wasPaid ? 'supplier:1' : '' },
    ] }]);
    await expect(page.locator('[data-balance="total"]')).toHaveText('10');
    await expect(page.locator('[data-balance="held"]')).toHaveText('2');
    await expect(page.locator('[data-card="中心仓"] [data-purchase-status]')).toHaveText(wasPaid ? '未购买' : '已购买');
    await page.locator('[data-section="history"]').click();
    await expect(page.locator('[data-purchase-stage]')).toHaveText(['变更前', '变更后']);
    await expect(page.locator('[data-purchase-flow] [data-purchase-status]')).toHaveText(
      wasPaid ? ['已购买', '未购买'] : ['未购买', '已购买'],
    );
    await expect(page.locator('[data-delta]')).toHaveText('8');
    await expect(page.locator('[data-stock-flow] span')).toHaveText(['8', '8']);
  });
}

test('入库共用四类地点，按单位过滤，跨分类保留选择，缺地址可直接选', async ({page})=>{
  const writes=await openInventory(page,'finished');
  await page.locator('[data-actions="101"]').getByText('入库').click();
  await page.locator('[data-qty="paid"] input').fill('2');
  await page.getByText('添加存储地点',{exact:true}).click();
  const picker=page.locator('.target-dialog');
  await expect(picker.locator('[data-site]')).toHaveCount(5);
  await picker.getByRole('tab',{name:'合伙人门店'}).click();
  await expect(picker.locator('[data-site]')).toHaveCount(1);
  await picker.getByRole('tab',{name:'内部供应商'}).click();
  await expect(picker.locator('[data-site]')).toContainText('工艺公司');
  await picker.getByRole('tab',{name:'外部供应商'}).click();
  const search=picker.getByPlaceholder('请输入地点名称/所属单位/地址');
  await search.fill('测试工厂');
  await expect(picker.locator('[data-site]')).toHaveCount(2);
  await picker.locator('[data-site="测试二库"] button').click();
  await search.clear();
  await picker.getByRole('tab',{name:'平台仓库'}).click();
  await picker.getByRole('button',{name:/备货仓.*暂未登记地址/}).click();
  await expect(picker.locator('[data-picked]').first()).toHaveAttribute('data-picked','备货仓');
  await picker.getByRole('button',{name:'确认选择'}).click();
  await expect(page.locator('[data-active-site="备货仓"]')).toContainText('暂未登记地址');
  await page.locator('[data-qty="paid"] input').fill('1');
  await page.getByRole('button',{name:'确认保存'}).click();
  await expect(page.locator('[data-total="101"]')).toHaveText('13');
  expect(writes).toEqual([{action:'入库',revision:7,lines:[
    {siteRef:'warehouse:1',purchased:true,quantity:2,note:'',providerKey:''},
    {siteRef:'warehouse:3',purchased:true,quantity:1,note:'',providerKey:''},
  ]}]);
});

test('列表跨地点出库区分购买状态，不能动用锁定数量', async ({page})=>{
  const writes=await openInventory(page,'accessory',{unpaid:true});
  await page.locator('[data-list-issue="101"]').click();
  const dialog=page.locator('.list-issue-dialog');
  await expect(dialog.locator('.split-receipt')).toHaveCSS('display','flex');
  await expect(dialog.locator('.split-workspace')).toHaveCSS('display','grid');
  await expect(dialog.locator('.split-workspace')).toHaveCSS('grid-template-columns',/^\S+px \S+px$/);
  await expect(dialog.locator('.sku-item')).toHaveCSS('display','flex');
  const send=dialog.getByRole('button',{name:'确认出库'});
  const amount=dialog.locator('[data-source] input');
  await checkPositiveQuantity(amount);
  await amount.fill('7');
  await expect(send).toBeDisabled();
  await expect(dialog.getByText('超过可出库数量')).toBeVisible();
  await amount.fill('6');
  await dialog.locator('textarea').fill('未购买');
  await dialog.locator('[data-location="周转仓"]').click();
  await amount.fill('2');
  await expect(dialog.locator('[data-after]')).toHaveText('2');
  await send.click();
  await expect(page.locator('[data-available="101"]')).toHaveText('0');
  for (const action of ['issue','transfer']) {
    await expect(page.locator('[data-list-'+action+'="101"]')).toHaveAttribute('aria-disabled','true');
  }
  expect(writes).toEqual([{revision:7,action:'出库',lines:[
    {balanceId:1,quantity:6,note:'未购买'},{balanceId:2,quantity:2,note:''},
  ]}]);
});

test('列表调拨跨来源校验、修正、取消确认和两地互调', async ({page})=>{
  const writes=await openInventory(page,'finished');
  await page.locator('[data-list-transfer="101"]').click();
  const dialog=page.locator('.allocation-dialog');
  await expect(dialog.locator('.split-receipt')).toHaveCSS('display','flex');
  await expect(dialog.locator('.alloc-split')).toHaveCSS('display','grid');
  await expect(dialog.locator('.alloc-split')).toHaveCSS('grid-template-columns',/^\S+px \S+px \S+px$/);
  await expect(dialog.locator('.alloc-split')).toHaveCSS('column-gap','0px');
  const picker=page.locator('.target-dialog');
  const next=dialog.getByRole('button',{name:'调拨',exact:true});
  async function select(from:string,...sites:string[]) {
    await dialog.locator('[data-origin="'+from+'"]').click();
    await dialog.locator('[data-add-target]').click();
    await expect(picker.getByText('选择调入地点',{exact:true})).toBeVisible();
    await expect(picker.locator('[data-site="'+from+'"]')).toHaveCount(0);
    for(const name of sites) await picker.locator('[data-site="'+name+'"] button').click();
    await picker.getByRole('button',{name:'确认选择'}).click();
  }
  await select('中心仓','周转仓','备货仓');
  const amounts=dialog.locator('[data-drop] input');
  await checkPositiveQuantity(amounts.first());
  await amounts.last().fill('4');
  await amounts.first().fill('3');
  await expect(next).toBeDisabled();
  await expect(amounts.first()).toHaveAttribute('aria-invalid','true');
  await amounts.first().clear();
  await select('周转仓','中心仓');
  await amounts.first().fill('1');
  await next.click();
  await expect(dialog.locator('[data-origin="中心仓"]')).toContainText('待填数量');
  await expect(amounts.first()).toBeFocused();
  await amounts.first().fill('2');
  await next.click();
  const review=page.locator('[data-review]');
  await expect(review.locator('.sku-item')).toHaveCSS('display','flex');
  await expect(review.locator('.sums')).toHaveCSS('display','flex');
  await expect(review.locator('[data-source]')).toHaveCount(2);
  await expect(review.locator('[data-out]')).toHaveText(['6','1']);
  await expect(review.locator('[data-amount]')).toHaveText(['4','2','1']);
  await page.getByRole('button',{name:'取消',exact:true}).click();
  await expect(amounts.first()).toHaveValue('2');
  expect(writes).toEqual([]);
  await next.click();
  await page.getByRole('button',{name:'确认调拨'}).click();
  await expect(review).toHaveCount(0);
  expect(writes).toEqual([{revision:7,action:'调拨',lines:[
    {balanceId:1,siteRef:'warehouse:2',quantity:4,note:''},
    {balanceId:1,siteRef:'warehouse:3',quantity:2,note:''},
    {balanceId:2,siteRef:'warehouse:1',quantity:1,note:''},
  ]}]);
  await expect(page.locator('[data-total="101"]')).toHaveText('10');
});
