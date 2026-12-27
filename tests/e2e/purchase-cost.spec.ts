import { expect, test, type Page } from '@playwright/test';

const products = [
  { path: 'finished-stock-cost', kind: 'finished', title: '成品现货成本价管理' },
  { path: 'accessory-cost', kind: 'accessory', title: '配件成本价管理' },
  { path: 'slab-cost', kind: 'slab', title: '大板成本价管理' },
];

async function prepare(page: Page, readonly = false) {
  await page.addInitScript(permissions => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify({
      clientCode: 'supply-chain', id: 10, name: '采购甲', roles: ['OPERATOR'], permissions, dataPermission: 'all',
    }));
  }, readonly ? ['supply-chain.accessory-cost.view'] :
    products.flatMap(p => ['view','save'].map(action => 'supply-chain.' + p.path + '.' + action)));
  await page.route('**/api/admin/auth/contexts', route => route.fulfill({ json: { code: 0, data: [] } }));
  await page.route('**/api/open/media/*', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"/>',
  }));
  const writes: { kind: string; edits: unknown }[] = [];
  const changed = new Map<string,number>();
  await page.route('**/api/admin/purchase-costs/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const kind = url.pathname.split('/').at(-1)!;
    if (request.method() === 'PUT') {
      const edits = request.postDataJSON();
      writes.push({ kind, edits });
      changed.set(kind, edits[0].costPrice);
      return route.fulfill({ json: { code: 0, data: 1 } });
    }
    const slab = kind === 'slab';
    const records = [101,102,103].map((id,i) => ({
      id, productId: slab ? id : 71, label: '款式' + i, name: '首图样例', serialNo: 'A-' + id,
      lengthMm: 3200, widthMm: 1600, thicknessMm: 18, specImage: { url: '/api/open/media/variant' },
      costPrice: i === 0 ? changed.get(kind) ?? null : i === 1 ? 0 : 99, revision: 4,
      modifiedBy: i === 0 && changed.has(kind) ? '采购甲' : null,
    })).filter(r => String(r.id).includes(url.searchParams.get('keyword') || ''));
    const missing = records.filter(r => r.costPrice == null);
    const photos = Object.fromEntries(records.map(r => [r.productId, '/api/open/media/first-' + r.productId]));
    return route.fulfill({ json: { code: 0, data: { total: records.length, page: 1, missing: missing.length, photos,
      records: url.searchParams.get('missing') === 'true' ? missing : records } } });
  });
  return writes;
}

test('01 逐行录入使用商品首图，跨菜单保留草稿，分品类保存且不提交售价', async ({ page }) => {
  const writes = await prepare(page);
  await page.goto('/supply-chain/finished-stock-cost');
  const menu = page.locator('.side-nav');
  const cell = page.locator('.cost-grid [role=textbox]');
  const save = page.getByRole('button',{ name: '保存',exact: true });
  const main = page.getByRole('main');
  await expect(menu.getByText('商品定价',{exact:true})).toHaveCount(0);
  await expect(menu.locator('.menu-level-three-item')).toHaveText(products.map(p => p.title));
  for (const [i, product] of products.entries()) {
    if (i) await menu.getByText(product.title, { exact: true }).click();
    await expect(main.locator('th')).toHaveText([
      product.kind === 'slab' ? '大板名称 / 商品ID' : '商品名称 / 商品ID',
      product.kind === 'slab' ? '大板编号 / 尺寸' : '销售规格 / 规格ID',
      '成本价（元）','最后修改人','最后修改时间',
    ]);
    await expect(cell).toHaveCount(3);
    await expect(cell.nth(1)).toHaveText('0.00');
    for (let row=0;row<3;row++) {
      await expect(main.locator('.cost-photo img').nth(row)).toHaveAttribute('src',
        '/api/open/media/first-' + (product.kind === 'slab' ? 101 + row : 71));
    }
    await cell.first().click();
    await page.keyboard.type(i === 0 ? '0' : '128.65');
    await page.keyboard.press('Enter');
    await expect(cell.nth(1)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cell.nth(2)).toBeFocused();
    await expect(save).toBeEnabled();
  }
  for (const [i,product] of products.entries()) {
    await menu.getByText(product.title, { exact: true }).click();
    await expect(cell.first()).toHaveText(i === 0 ? '0.00' : '128.65');
    await main.getByText('未填写 1').click();
    await expect(cell).toHaveCount(1);
    await save.click();
    await expect(main.getByText('未填写 0')).toBeVisible();
    await expect(cell).toHaveCount(0);
    await expect(save).toBeDisabled();
    expect(writes[i]).toEqual({ kind: product.kind, edits: [
      { id: 101, productId: i === 2 ? 101 : 71, previous: null, revision: 4, costPrice: i === 0 ? 0 : 128.65 },
    ] });
  }
  await main.getByText('全部大板 3').click();
  await main.locator('.cost-search input').fill('101');
  await expect(cell).toHaveCount(1);
  await expect(main.getByText('采购甲')).toBeVisible();
  await main.getByRole('button', { name: '全屏显示' }).click();
  await expect(main.locator('.cost-board.expanded')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(main.locator('.cost-board.expanded')).toHaveCount(0);
});

test('采购查看身份只能读已获授权的品类', async ({ page }) => {
  const writes = await prepare(page,true);
  await page.goto('/supply-chain/slab-cost');
  await expect(page).toHaveURL(/\/supply-chain\/accessory-cost$/);
  await expect(page.locator('.side-nav .menu-level-three-item')).toHaveText(['配件成本价管理']);
  const cell = page.locator('.cost-grid [role=textbox]').first();
  await expect(cell).toHaveAttribute('aria-readonly','true');
  await expect(page.getByRole('button',{name:'保存',exact:true})).toHaveCount(0);
  expect(writes).toHaveLength(0);
});
