import { expect, test, type Locator } from '@playwright/test';
import { readFormOptionsMock } from './form-options-mock';
import { installAdminApiMocks } from './admin-api-mocks';
import { installAdminApiMocks as installAccessoryApiMocks } from './accessory-api-mocks';

const surfaces = [
  ['admin', '/finished-stock-management', 'finished-products'],
  ['admin', '/accessory-management', 'accessory-products'],
  ['admin', '/slab-management', 'slabs'],
  ['supply-chain', '/supply-chain/finished-stock-management', 'finished-products'],
  ['supply-chain', '/supply-chain/accessory-management', 'accessory-products'],
  ['supply-chain', '/supply-chain/slab-management', 'slabs'],
  ['store', '/store/finished-stock-management', 'store-finished-products'],
  ['store', '/store/accessory-management', 'store-accessory-products'],
] as const;
for (const [client, path, resource] of surfaces) {
  const products = ['warehouse', 'selling', 'soldOut', 'recycle'].map((status, i) => ({
    id: 71 + i,
    productId: 1071 + i,
    name: `选择规则商品${status}`,
    status,
    effectiveStatus: status,
    sourceStatus: client === 'store' ? 'selling' : status,
    sourceUnavailable: false,
    totalStock: 2,
    stock: 2,
    quantity: 2,
    imageUrls: [],
    attributes: [],
    variants: [],
    prices: [],
    markupPrices: [],
    offShelfRecords: [],
    specDimensions: [],
    skus: [],
    attributeNames: {},
    price: { cost: 10, guide: 20 },
  }));

  const stockTest = test.extend<{ inventory: Locator }>({
    inventory: async ({ page }, use) => {
      await (resource.includes('accessory') ? installAccessoryApiMocks : installAdminApiMocks)(page);
      const prefix = `${client}.${path.split('/').at(-1)}`;
      await page.addInitScript(
        ({ client, prefix }) => {
          localStorage.setItem('zdm-admin-token', 'dev-token');
          localStorage.setItem(
            'zdm-admin-user',
            JSON.stringify({
              id: 7,
              name: '选择权限测试',
              clientCode: client === 'store' ? 'admin' : client,
              ...(client === 'store' ? { tenantId: 1, storeId: 2, storeType: 'cityPartner' } : {}),
              roles: ['OPERATOR'],
              dataPermission: 'all',
              permissions: [
                ...['all', 'warehouse', 'selling', 'sold-out', 'recycle'].map((tab) => `${prefix}.${tab}.view`),
                ...(localStorage.getItem('selection-test-granted') === 'recover'
                  ? ['edit', 'restore', 'shelf'].map((action) => `${prefix}.sold-out.${action}`)
                  : []),
                ...(localStorage.getItem('selection-test-granted') === 'yes'
                  ? client === 'admin' ? [`${prefix}.selling.batch-off-shelf`] : [`${prefix}.warehouse.delete`, `${prefix}.recycle.clear`]
                  : []),
              ],
            }),
          );
        },
        { client, prefix },
      );
      for (const option of ['attribute-template-options', 'price-level-options', resource.startsWith('store-') ? 'list/categories' : 'categories']) {
        await page.route(`**/api/admin/${resource}/${option}`, (route) => route.fulfill({ json: { code: 0, data: [] } }));
      }
      let writes = 0;
      page.on('request', (request) => {
        if (request.url().includes(`/api/admin/${resource}`) && request.method() !== 'GET') writes++;
      });
      await page.route(`**/api/admin/${resource}`, (route) => route.fulfill({ json: { code: 0, data: products } }));
      await use(page.getByRole('main'));
      expect(writes).toBe(0);
    },
  });

  stockTest.describe(path, () => {
    for (const tab of ['all', 'warehouse', 'selling', 'soldOut', ...(client === 'admin' ? [] : ['recycle'])]) {
      stockTest(`hides selection without a batch permission on ${tab}`, async ({ page, inventory: main }) => {
        await page.goto(`${path}?tab=${tab}`);
        await expect(main.getByText(`选择规则商品${client === 'admin' ? 'selling' : tab === 'all' ? 'warehouse' : tab}`, { exact: true })).toBeVisible();
        await expect(main.locator('thead, tbody').getByRole('checkbox')).toHaveCount(0);
      });
    }

    if (client === 'supply-chain' && resource !== 'slabs') {
      stockTest('sold-out recovery uses its own grants and requires a selection', async ({ page, inventory: main }) => {
        await page.goto(`${path}?tab=soldOut`);
        await page.evaluate(() => localStorage.setItem('selection-test-granted', 'recover'));
        await page.reload();
        const row = main.locator('tbody tr').filter({ hasText: '选择规则商品soldOut' });
        await expect(row.getByText('编辑', { exact: true })).toBeVisible();
        await expect(row.getByText('详情', { exact: true })).toHaveCount(0);
        for (const label of ['放回仓库', '上架']) {
          await expect(row.getByText(label, { exact: true })).toBeVisible();
          await expect(main.getByRole('button', { name: '批量' + label, exact: true })).toBeDisabled();
        }
        await row.locator('.t-checkbox').first().click();
        for (const label of ['放回仓库', '上架']) {
          await expect(main.getByRole('button', { name: '批量' + label, exact: true })).toBeEnabled();
        }
        await expect(main.getByRole('button', { name: '批量删除' })).toHaveCount(0);
      });
    }

    stockTest('granting a batch permission enables selection and changing tabs clears it', async ({ page, inventory: main }) => {
      await page.goto(`${path}?tab=${client === 'admin' ? 'selling' : 'warehouse'}`);
      await expect(main.getByText(client === 'admin' ? '选择规则商品selling' : '选择规则商品warehouse', { exact: true })).toBeVisible();
      const tableSelection = main.locator('thead, tbody').getByRole('checkbox');
      await expect(tableSelection).toHaveCount(0);
      await page.evaluate(() => localStorage.setItem('selection-test-granted', 'yes'));
      await page.goto(`${path}?tab=${client === 'admin' ? 'selling' : 'warehouse'}`);
      const batchDelete = main.getByRole('button', { name: client === 'admin' ? '批量下架' : '批量删除', exact: true });
      await expect(batchDelete).toBeDisabled();
      await expect(tableSelection).toHaveCount(2);
      await main.locator('tbody .t-checkbox__input').click();
      await expect(main.locator('tbody input[type=checkbox]:checked')).toHaveCount(1);
      await expect(batchDelete).toBeEnabled();
      await expect(main.getByText('已选 1 项', { exact: true })).toBeVisible();
      if (client === 'admin') {
        await expect(main.locator('.t-tabs__nav-item')).toHaveCount(0);
        await page.goto(`${path}?tab=warehouse`);
        await expect(main.getByText('选择规则商品selling', { exact: true })).toBeVisible();
        await expect(batchDelete).toBeDisabled();
        await expect(main.getByText('已选 1 项', { exact: true })).toHaveCount(0);
        return;
      }
      await main
        .locator('.t-tabs__nav-item')
        .filter({ hasText: /^已上架/ })
        .click();
      await expect(tableSelection).toHaveCount(0);
      await expect(main.getByText('已选 1 项', { exact: true })).toHaveCount(0);
      await main
        .locator('.t-tabs__nav-item')
        .filter({ hasText: /^仓库中/ })
        .click();
      await expect(batchDelete).toBeDisabled();
    });

    stockTest.describe('with batch permissions', () => {
      stockTest.use({
        storageState: async ({ baseURL }, use) => {
          if (!baseURL) throw Error('库存列表测试需要配置 baseURL');
          await use({
            cookies: [],
            origins: [
              {
                origin: new URL(baseURL).origin,
                localStorage: [{ name: 'selection-test-granted', value: 'yes' }],
              },
            ],
          });
        },
      });

      stockTest('hides selection on all and recycle and honors a revoked permission after reload', async ({ page, inventory: main }) => {
        const tableSelection = main.locator('thead, tbody').getByRole('checkbox');
        for (const tab of ['all', client === 'admin' ? 'warehouse' : 'recycle']) {
          await page.goto(`${path}?tab=${tab}`);
          await expect(main.getByText(`选择规则商品${client === 'admin' ? 'selling' : tab === 'all' ? 'warehouse' : tab}`, { exact: true })).toBeVisible();
          await expect(tableSelection).toHaveCount(client === 'admin' ? 2 : 0);
        }
        const clear = main.getByRole('button', { name: '清空回收站', exact: true });
        if (client === 'admin') {
          await expect(clear).toHaveCount(0);
          await expect(main.locator('.t-tabs__nav-item').filter({hasText:'回收站'})).toHaveCount(0);
        } else await expect(clear).toBeEnabled();
        await page.evaluate(() => localStorage.removeItem('selection-test-granted'));
        await page.goto(`${path}?tab=warehouse`);
        await expect(main.getByText(client === 'admin' ? '选择规则商品selling' : '选择规则商品warehouse', { exact: true })).toBeVisible();
        await expect(tableSelection).toHaveCount(0);
      });

      if (client === 'store') {
        for (const target of ['row', 'page'] as const) {
          for (const roundTrip of [false, true]) {
            const change = roundTrip ? 'a tab round trip' : 'leaving the tab';
            stockTest(`discards a pending ${target} selection response after ${change}`, async ({ page, inventory: main }) => {
              const batchDelete = main.getByRole('button', { name: '批量删除', exact: true });
              await page.goto(`${path}?tab=warehouse`);
              await expect(main.getByText('选择规则商品warehouse', { exact: true })).toBeVisible();
              let release!: () => void;
              let entered!: () => void;
              const pending = new Promise<void>((resolve) => {
                release = resolve;
              });
              const requested = new Promise<void>((resolve) => {
                entered = resolve;
              });
              const endpoint = `**/api/admin/${resource}`;
              const delayed = async (route: import('@playwright/test').Route) => {
                entered();
                await pending;
                await route.fulfill({
                  json: { code: 0, data: products.map((product) => ({ ...product, name: `过期回包${product.status}` })) },
                });
              };
              await page.route(endpoint, delayed);
              await main.locator(`${target === 'row' ? 'tbody' : 'thead'} .t-checkbox__input`).click();
              await requested;
              await main
                .locator('.t-tabs__nav-item')
                .filter({ hasText: /^已上架/ })
                .click();
              if (roundTrip)
                await main
                  .locator('.t-tabs__nav-item')
                  .filter({ hasText: /^仓库中/ })
                  .click();
              const returned = page.waitForResponse((response) => response.url().endsWith(`/api/admin/${resource}`));
              release();
              await (await returned).finished();
              // Let the response continuation and Vue rendering finish before checking stale writes.
              await page.evaluate(
                () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
              );
              await expect(
                main.getByText(`选择规则商品${roundTrip ? 'warehouse' : 'selling'}`, { exact: true }),
              ).toBeVisible();
              await expect(main.getByText(/^过期回包/)).toHaveCount(0);
              await expect(main.locator('input[type=checkbox]:checked')).toHaveCount(0);
              await expect(main.getByText('已选 1 项', { exact: true })).toHaveCount(0);
              if (!roundTrip)
                await main
                  .locator('.t-tabs__nav-item')
                  .filter({ hasText: /^仓库中/ })
                  .click();
              await expect(batchDelete).toBeDisabled();
              await page.unroute(endpoint, delayed);
            });
          }
        }
      }
    });
  });
}

for (const resource of ['finished-products', 'accessory-products'] as const) {
  test(`${resource} form options abort only an obsolete document and preserve collection overrides`, async ({
    page,
  }) => {
    await (resource === 'accessory-products' ? installAccessoryApiMocks : installAdminApiMocks)(page);
    let entered!: () => void;
    let release!: () => void;
    const requested = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    const categories = [{ id: 777, name: '当前文档分类', parentId: null, status: 'enabled' }];
    await page.route('**/api/admin/product-categories', async (route) => {
      if (first) {
        first = false;
        entered();
        await pending;
        await route.abort('aborted');
      } else await route.fulfill({ json: { code: 0, data: categories } });
    });
    await page.route('**/fixture-options-start', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><script>fetch('/api/admin/${resource}/form-options')</script>`,
      }),
    );
    await page.route('**/fixture-options-next', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>current document</p>' }),
    );
    await page.goto('/fixture-options-start');
    await requested;
    await page.goto('/fixture-options-next');
    release();
    const options = await page.evaluate(
      async (resource) => (await (await fetch(`/api/admin/${resource}/form-options`)).json()).data,
      resource,
    );
    expect(options.categories).toEqual(categories);
    expect(Array.isArray(options.attributes)).toBe(true);
    expect(Array.isArray(options.suppliers)).toBe(true);
    await expect(page.getByText('current document', { exact: true })).toBeVisible();
  });
}

test('form options mock propagates real fixture errors without aborting or retrying', async () => {
  const failure = new Error('fixture response is invalid');
  let evaluations = 0;
  let aborts = 0;
  await expect(
    readFormOptionsMock(
      {
        evaluate: async () => {
          evaluations++;
          throw failure;
        },
      },
      {
        abort: async () => {
          aborts++;
        },
      },
    ),
  ).rejects.toBe(failure);
  expect(evaluations).toBe(1);
  expect(aborts).toBe(0);
});
