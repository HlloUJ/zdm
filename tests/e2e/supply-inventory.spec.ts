import { expect, test, type Page } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';

async function openInventory(page: Page, kind: 'finished' | 'accessory') {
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
  const balances = sites.map((site, index) => ({
    id: index + 1, skuId: 101, site, provider: '', providerKey: '', quantity: index ? 2 : 8, locked: index ? 0 : 2,
  }));
  const snapshot = {
    products: { records: [{ id: 101, productId: 55, name: '测试商品', label: '白', photo: null, revision: 7 }], total: 1, page: 1 },
    photos: {}, balances, directory: { sites, parties: [] },
    holds: [{ balanceId: 1, number: 'XS000001', store: '泉州旗舰店', responsible: '林晓', phone: '100 0000 0000', quantity: 2 }],
  };
  await page.route('**/api/admin/supply-inventory/' + kind + '**', route => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      writes.push(body);
      for (const line of body.lines) {
        const balance = balances.find(b => b.id === line.balanceId || b.site.ref === line.siteRef)!;
        balance.quantity = body.action === '盘点' ? line.quantity : balance.quantity + line.quantity;
      }
      const total = balances.reduce((sum, b) => sum + b.quantity, 0);
      return route.fulfill({ json: { code: 0, data: { total, available: total - 2 } } });
    }
    return route.fulfill({ json: { code: 0, data: snapshot } });
  });
  await page.goto('/supply-chain/' + (kind === 'finished' ? 'finished-stock' : kind) + '-inventory');
  await expect(page.locator('[data-total="101"]')).toHaveText('10');
  await expect(page.locator('[data-available="101"]')).toHaveText('8');
  return writes;
}

test('多地点入库逐处校验备注和数量，合并提交后刷新库存', async ({ page }) => {
  const writes = await openInventory(page, 'finished');
  await page.locator('[data-actions="101"]').getByText('入库').click();
  await page.locator('[data-active-site="中心仓"] textarea').fill('分开包装');
  await expect(page.locator('[data-location="中心仓"]')).toContainText('待填入库数量');
  await page.locator('[data-location="周转仓"]').click();
  await page.locator('[data-qty="paid"] input').fill('4');
  const save = page.getByRole('button', { name: '确认保存', exact: true });
  await save.click();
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

test('配件详情按实际数量盘点，缺货警告不阻止提交，保留锁定订单', async ({ page }) => {
  const writes = await openInventory(page, 'accessory');
  await page.locator('[data-detail="101"]').click();
  await expect(page.locator('[data-card="中心仓"]')).toBeVisible();
  await expect(page.getByText('购买变更')).toHaveCount(0);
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
