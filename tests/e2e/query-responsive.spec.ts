import { productWarehouseUrl } from './product-test-navigation';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';
import { installAdminApiMocks as installAccessoryApiMocks } from './accessory-api-mocks';
import { expectOfficialLayout } from './filter-layout-assertions';

// Accessory route wrappers reuse these exact existing query implementations.
// Include catalog, pricing and store routes in the same viewport/overlap assertions.
const sharedQuerySources: Record<string, string> = {
  // Slab pricing uses its own sheet toolbar. The same viewport matrix runs in slab-pricing-sheet.spec.ts.
  '/supply-chain/slab-pricing': 'src/pages/slab/pricing/PricingSheet.vue',
  '/supply-chain/accessory-pricing': 'src/pages/finished-stock/management/index.vue',
  '/accessory-management': 'src/pages/finished-stock/management/index.vue',
  '/supply-chain/accessory-management': 'src/pages/finished-stock/supply-chain/index.vue',
  '/store/accessory-management': 'src/pages/finished-stock/store/index.vue',
};
const routes = [
  ...readFileSync('src/router/index.ts', 'utf8').matchAll(
    /path: '([^']+)'[\s\S]*?component: \(\) => import\('([^']+)'\)/g,
  ),
]
  .filter(
    ([, route, file]) =>
      !route.includes(':') &&
      route !== '/store/customer-management' &&
      readFileSync(sharedQuerySources[route] ?? file.replace('@/', 'src/'), 'utf8').includes('zdm-admin-filter-form'),
  )
  .map(([, route]) => route);

for (const route of routes) {
  test(`shared query layout preserves desktop and adapts without overlap on ${route}`, async ({ page }) => {
    await page.addInitScript((route) => {
      const store = route.startsWith('/store/') || route === '/store-category-management';
      const clientCode = route.includes('supply-chain') || [
        '/supplier-management', '/supplier-supply-type-management', '/finished-stock-craft', '/slab-origin',
        '/slab-variety', '/slab-grade', '/slab-texture', '/slab-color', '/markup-configuration',
      ].includes(route) ? 'supply-chain' : 'admin';
      localStorage.setItem('zdm-admin-token', 'dev-token');
      localStorage.setItem(
        'zdm-admin-user',
        JSON.stringify({
          id: 1,
          clientCode,
          name: '韩健',
          roles: ['SUPER_ADMIN'],
          permissions: ['all'],
          dataPermission: 'all',
          ...(store ? { tenantId: 1, storeId: 1, storeType: 'cityPartner' } : {}),
        }),
      );
    }, route);
    if (route.includes('accessory-management') || route.includes('accessory-pricing')) await installAccessoryApiMocks(page);
    else await installAdminApiMocks(page);
    const sheet = ['/supply-chain/finished-stock-pricing', '/supply-chain/accessory-pricing'].includes(route);
    if (sheet) {
      const kind = route.includes('accessory') ? 'accessory' : 'finished';
      for (const endpoint of ['pricing', 'price-level-options', 'attribute-template-options']) {
        await page.route('**/api/admin/' + kind + '-products/' + endpoint, req => req.fulfill({ json: { code: 0, data: [] } }));
      }
    }
    await page.goto(productWarehouseUrl(route));
    const forms = page.locator('.t-form.zdm-admin-filter-form:visible');
    const toolbar = page.locator('.sheet-board .zdm-admin-list-toolbar');
    await expect(sheet ? toolbar : forms.first()).toBeVisible();
    for (const width of [1366, 1024, 992, 991, 768, 619, 375]) {
      await page.setViewportSize({ width, height: 858 });
      await test.step(`viewport ${width}`, async () => {
        if (sheet) {
          const controls = [toolbar.locator('input').first(), toolbar.getByText(/全部规格/),
            toolbar.getByText(/缺价规格/), toolbar.getByRole('button', { name: '全屏显示' })];
          for (const control of controls) await expect(control).toBeVisible();
          const rects = await Promise.all(controls.map(control => control.boundingBox()));
          for (const [index, a] of rects.entries()) {
            expect(a!.width).toBeGreaterThan(0);
            for (const b of rects.slice(index + 1)) {
              expect(a!.x + a!.width <= b!.x + 1 || b!.x + b!.width <= a!.x + 1 ||
                a!.y + a!.height <= b!.y + 1 || b!.y + b!.height <= a!.y + 1).toBe(true);
            }
          }
        } else {
          for (const form of await forms.all()) await expectOfficialLayout(page, form);
        }
      });
    }
  });
}
