import { expect, test } from '@playwright/test';
import { clickOpenedDialogConfirmation, waitForOpenedDialog } from './dialog-confirmation';
import { installAdminApiMocks } from './admin-api-mocks';
import { installAdminApiMocks as installAccessoryApiMocks } from './accessory-api-mocks';
const surfaces = [
  { path: '/finished-stock-management', resource: 'finished-products' },
  { path: '/accessory-management', resource: 'accessory-products' },
  { path: '/slab-management', resource: 'slabs' },
] as const;
for (const surface of surfaces)
  for (const outcome of ['success', 'partial']) {
    test(`${surface.path} ${outcome} withdraws products once at source and refreshes supervision`, async ({
      page,
    }) => {
      await (surface.resource === 'accessory-products' ? installAccessoryApiMocks : installAdminApiMocks)(page);
      if (surface.resource !== 'slabs') {
        for (const option of ['attribute-template-options', 'price-level-options'])
          await page.route(`**/api/admin/${surface.resource}/${option}`, (route) =>
            route.fulfill({ json: { code: 0, data: [] } }),
          );
      }
      const prefix = `admin.${surface.path.slice(1)}`;
      await page.addInitScript(
        ({ prefix }) => {
          localStorage.setItem('zdm-admin-token', 'dev-token');
          localStorage.setItem(
            'zdm-admin-user',
            JSON.stringify({
              id: 1,
              name: '运营批量测试',
              clientCode: 'admin',
              roles: ['OPERATOR'],
              permissions: [
                `${prefix}.all.view`,
                `${prefix}.warehouse.view`,
                `${prefix}.selling.view`,
                `${prefix}.selling.batch-off-shelf`,
              ],
              dataPermission: 'all',
            }),
          );
        },
        { prefix },
      );
      const products = [71, 72, 73, 74, 75].map((id) => ({
        id,
        name: `批量商品${id}`,
        status: 'selling',
        sourceStatus: 'selling',
        sourceUnavailable: false,
        sourceMessage: '',
        createdAt: `2026-10-30T09:${id - 60}:00`,
        totalStock: 2,
        stock: 2,
        attributes: [],
        variants: [],
        offShelfRecords: [],
        specDimensions: [],
      }));
      await page.route(`**/api/admin/${surface.resource}`, (route) =>
        route.fulfill({ json: { code: 0, data: products } }),
      );
      await page.route('**/api/admin/' + surface.resource + '/action-check', route => route.fulfill({json:{code:0,data:true}}));
      let requests = 0;
      const partial = outcome === 'partial';
      await page.route(`**/api/admin/${surface.resource}/batch-off-shelf`, (route) => {
        requests++;
        expect(route.request().method()).toBe('POST');
        const payload = route.request().postDataJSON();
        expect(payload.ids.slice().sort()).toEqual([71,72,73,74,75]);
        expect(payload.reason).toBe('价格调整');
        for (const product of products) {
          if (!partial || product.id !== 72) product.sourceStatus = product.status = 'warehouse';
        }
        return route.fulfill({ json: { code: 0, data: {
          total: 5, successCount: partial ? 4 : 5, failureCount: partial ? 1 : 0,
          failures: partial ? [{id:72, code:'STATE_CHANGED', reason:'商品状态已变化'}] : [],
        } } });
      });
      await page.goto(`${surface.path}?tab=selling`);
      const main = page.getByRole('main');
      await expect(main.locator('tbody tr')).toHaveCount(5);
      await expect(main.getByRole('button', {name:'批量上架'})).toHaveCount(0);
      await main.locator('thead .t-checkbox__input').click();
      await main.getByRole('button', {name:'批量下架', exact:true}).click();
      const dialog = page.locator('.t-dialog:visible');
      await waitForOpenedDialog(dialog);
      await dialog.locator('.t-select').click();
      await page.locator('.t-select-option:visible').getByText('价格调整', { exact: true }).click();
      await clickOpenedDialogConfirmation(dialog,'确认批量下架');
      if (partial) await expect(page.locator('.zdm-admin-feedback')).toContainText('72 商品状态已变化');
      await expect(main.getByText('批量商品71',{exact:true})).toHaveCount(0);
      await expect(main.getByText('批量商品72',{exact:true})).toHaveCount(partial ? 1 : 0);
      await expect(main.locator('tbody input[type=checkbox]:checked')).toHaveCount(0);
      await expect(main.locator('.t-tabs__nav-item')).toHaveCount(0);
      await expect(main.locator('tbody tr').filter({ hasText: '批量商品' })).toHaveCount(partial ? 1 : 0);
      await expect(main.getByRole('button', { name: '批量下架', exact: true })).toBeDisabled();
      expect(requests).toBe(1);
    });
  }
