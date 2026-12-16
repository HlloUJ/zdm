import { productWarehouseUrl } from './product-test-navigation';
import { expect, test } from '@playwright/test';

import { installAdminApiMocks } from './admin-api-mocks';

test('shows the login page', async ({ page }) => {
  await page.goto(productWarehouseUrl('/login'));
  await expect(page.getByRole('heading', { name: '欢迎登录' })).toBeVisible();
  await expect(page.getByPlaceholder('请输入手机号')).toHaveValue('');
  await expect(page.getByPlaceholder('请输入验证码')).toHaveValue('');
});

test('stores and displays the logged-in user', async ({ page }) => {
  await installAdminApiMocks(page);
  await page.route('**/api/admin/auth/login', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 0,
        message: 'ok',
        data: {
          token: 'dev-token:2',
          user: {
            id: 2,
            name: '测试员工',
            phone: '15900000001',
            roles: ['OPERATION_MANAGER'],
            roleNames: ['运营经理'],
            identityType: 'platform_admin',
            permissions: ['admin.permission-management.employee-management.view'],
          },
        },
      }),
    });
  });

  await page.goto(productWarehouseUrl('/login'));
  await page.getByPlaceholder('请输入手机号').fill('15900000001');
  await page.getByPlaceholder('请输入验证码').fill('888888');
  await page.getByRole('button', { name: '登录' }).click();

  await expect(page).toHaveURL(/\/employee-management$/);
  await expect(page.locator('.top-nav .user-name')).toHaveText('测试员工');
  await expect(page.locator('.top-nav .user-role')).toHaveText('运营经理');
  const account = page.locator('.top-nav .user-meta');
  await expect(account).toHaveCSS('flex-direction', 'row');
  await expect(account).toHaveCSS('background-color', 'rgb(238, 245, 255)');
  await expect(account).toHaveCSS('height', '38px');
  await expect(account.locator('.account-paw')).toHaveCSS('color', 'rgb(240, 147, 57)');
  await expect(page.locator('.top-actions .t-avatar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '消息通知' })).toBeVisible();
  await expect(page.getByRole('button', { name: '退出登录' })).toBeVisible();
});

test('logs out and clears the local account session', async ({ page }) => {
  const unexpectedApiRequests: string[] = [];
  let logoutRequests = 0;
  // This page test must never fall through to the shared development API.
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname === '/api/admin/auth/contexts' && request.method() === 'GET') {
      await route.fulfill({ json: { code: 0, data: [] } });
    } else if (pathname === '/api/admin/auth/logout' && request.method() === 'POST') {
      logoutRequests += 1;
      await route.fulfill({ json: { code: 0, data: true } });
    } else {
      unexpectedApiRequests.push(`${request.method()} ${pathname}`);
      await route.abort('blockedbyclient');
    }
  });
  await page.addInitScript(() => {
    window.localStorage.setItem('zdm-admin-token', 'dev-token:1');
    window.localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 1,
        name: '超级管理员',
        phone: '19900009901',
        roles: ['SUPER_ADMIN'],
        permissions: ['all'],
        dataPermission: 'all',
      }),
    );
  });

  await page.goto(productWarehouseUrl('/dashboard'));
  await page.getByRole('button', { name: /退出登录/ }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: '欢迎登录' })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('zdm-admin-token'))).toBeNull();
  expect(await page.evaluate(() => window.localStorage.getItem('zdm-admin-user'))).toBeNull();
  expect(logoutRequests).toBe(1);
  expect(unexpectedApiRequests).toEqual([]);
});

test('built-in super admin switches to the supply-chain system with full scoped access', async ({ page }) => {
  await installAdminApiMocks(page);
  const contexts = [
    { identityId: 1, identityType: 'platform_admin', clientCode: 'admin', tenantId: null, storeId: null },
    { identityId: 2, identityType: 'platform_admin', clientCode: 'supply-chain', tenantId: null, storeId: null },
  ];
  await page.route('**/api/admin/auth/contexts', (route) => route.fulfill({ json: { code: 0, data: contexts } }));
  await page.route('**/api/admin/auth/switch-identity', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: {
          token: 'supply-chain-super-admin-token',
          user: {
            id: 1,
            identityId: 2,
            identityType: 'platform_admin',
            clientCode: 'supply-chain',
            name: '超级管理员',
            phone: '19900009901',
            roles: ['SUPER_ADMIN'],
            permissions: ['all'],
            dataPermission: 'all',
          },
        },
      },
    }),
  );
  await page.addInitScript(() => {
    if (!window.localStorage.getItem('zdm-admin-token')) {
      window.localStorage.setItem('zdm-admin-token', 'admin-super-admin-token');
      window.localStorage.setItem(
        'zdm-admin-user',
        JSON.stringify({
          id: 1,
          identityId: 1,
          identityType: 'platform_admin',
          clientCode: 'admin',
          name: '超级管理员',
          phone: '19900009901',
          roles: ['SUPER_ADMIN'],
          permissions: ['all'],
          dataPermission: 'all',
        }),
      );
    }
  });

  await page.goto(productWarehouseUrl('/dashboard'));
  const identityNavigations: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) identityNavigations.push(request.url());
  });
  await page.locator('.brand-context-select').click();
  await expect(page.locator('.identity-trigger-icon [data-kind="chart-line-board"]')).toBeVisible();
  const supply = page.locator('.t-select-option').filter({ hasText: '供应链协同系统' });
  await expect(supply.locator('[data-kind="undertake-delivery"]')).toBeVisible();
  await Promise.all([page.waitForEvent('load'), page.getByText('供应链协同系统', { exact: true }).click()]);
  await expect(page.locator('.identity-trigger-icon [data-kind="undertake-delivery"]')).toBeVisible();
  expect(identityNavigations).toHaveLength(1);
  await expect(page.locator('.brand-context-label .identity-name')).toHaveText('供应链协同系统');
  await page.locator('.side-nav').getByText('商品管理', { exact: true }).click();
  await expect(page.locator('.side-nav [data-menu-path="/supply-chain/finished-stock-management"]')).toBeVisible();
  await expect(page.locator('.side-nav [data-menu-path="/supply-chain/slab-management"]')).toBeVisible();
  await expect(page.locator('.side-nav [data-menu-path="/finished-stock-management"]')).toHaveCount(0);
  await expect(page.locator('.side-nav [data-menu-path="/tenant-management"]')).toHaveCount(0);
});

for (const storeCount of [1, 2]) {
  test(`shows only stores in the brand switcher with ${storeCount} stores`, async ({ page }) => {
    await installAdminApiMocks(page);
    await page.route('**/api/admin/auth/contexts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 0,
          message: 'ok',
          data: [
            {
              identityId: 1,
              identityType: 'tenant_admin',
              tenantId: 1,
              storeId: null,
              tenantName: '华东石材',
              storeName: null,
              storeType: null,
            },
            {
              identityId: 11,
              identityType: 'store_admin',
              tenantId: 1,
              storeId: 1,
              tenantName: '华东石材',
              storeName: '杭州体验门店',
              storeType: 'cityPartner',
            },
            {
              identityId: 12,
              identityType: 'store_admin',
              tenantId: 1,
              storeId: 2,
              tenantName: '华东石材',
              storeName: '宁波体验门店',
              storeType: 'cityPartner',
            },
          ].slice(0, storeCount + 1),
        }),
      });
    });
    await page.addInitScript(() => {
      window.localStorage.setItem('zdm-admin-token', 'dev-token:1');
      window.localStorage.setItem(
        'zdm-admin-user',
        JSON.stringify({
          id: 1,
          identityId: 11,
          identityType: 'store_admin',
          tenantId: 1,
          tenantName: '华东石材',
          storeId: 1,
          storeName: '杭州体验门店',
          storeType: 'cityPartner',
          name: '超级管理员',
          phone: '19900009901',
          roles: ['SUPER_ADMIN'],
          permissions: ['all'],
          dataPermission: 'all',
        }),
      );
    });

    await page.goto(productWarehouseUrl('/dashboard'));

    await expect(page.locator('.top-actions .t-select')).toHaveCount(0);
    if (storeCount === 1) {
      await expect(page.locator('.identity-static')).toContainText('杭州体验门店');
      await expect(page.locator('.identity-static .identity-type')).toHaveText('门店端 · 合伙人门店');
      await expect(page.locator('.top-nav .t-tag')).toHaveCount(0);
      await expect(page.locator('.brand-context-select')).toHaveCount(0);
    } else {
      await expect(page.locator('.brand-context-select')).toBeVisible();
      await page.locator('.brand-context-select').click();
      await expect(page.getByText('华东石材', { exact: true })).toHaveCount(0);
      await expect(page.getByText('宁波体验门店', { exact: true })).toBeVisible();
      const option = page.locator('.t-select-option').filter({ hasText: '宁波体验门店' });
      await expect(option.locator('.identity-name')).toHaveText('宁波体验门店');
      await expect(option.locator('.identity-type')).toHaveText('门店端 · 合伙人门店');
      await expect(page.locator('.t-select-option .identity-current-check')).toHaveCount(1);
      await expect(
        page.locator('.t-select-option').filter({ hasText: '杭州体验门店' }).locator('.identity-current-check'),
      ).toBeVisible();
      const nameBox = await option.locator('.identity-name').boundingBox();
      const typeBox = await option.locator('.identity-type').boundingBox();
      expect(typeBox!.y).toBeGreaterThanOrEqual(nameBox!.y + nameBox!.height);
      const rowBox = await option.boundingBox();
      expect(rowBox!.height).toBeGreaterThanOrEqual(nameBox!.height + typeBox!.height + 8);
      expect(typeBox!.y + typeBox!.height).toBeLessThanOrEqual(rowBox!.y + rowBox!.height - 4);
      const options = page.locator('.t-select-option');
      for (let index = 0; index < (await options.count()); index++) {
        const row = options.nth(index);
        const box = await row.boundingBox();
        const detail = await row.locator('.identity-type').boundingBox();
        expect(detail!.y + detail!.height).toBeLessThanOrEqual(box!.y + box!.height - 4);
        if (index > 0) {
          const previous = await options.nth(index - 1).boundingBox();
          expect(box!.y).toBeGreaterThanOrEqual(previous!.y + previous!.height);
        }
      }
      const current = options.filter({ hasText: '杭州体验门店' });
      const currentBox = await current.boundingBox();
      const checkBox = await current.locator('.identity-current-check').boundingBox();
      expect(currentBox!.x + currentBox!.width - checkBox!.x - checkBox!.width).toBeLessThanOrEqual(16);
      await expect(page.locator('.identity-context-input')).toHaveClass(/t-input--borderless/);
      await expect(page.locator('.identity-context-input')).toHaveCSS('outline-style', 'none');
      await expect(page.locator('.identity-trigger-icon')).toHaveCSS('width', '32px');
      await expect(current.locator('.identity-option-icon')).toHaveCSS('width', '34px');
      await expect(page.locator('.identity-panel-heading')).toHaveText('切换身份');
      await expect(page.locator('.identity-trigger-icon [data-kind="storefront"]')).toBeVisible();
      await expect(current.locator('.identity-option-icon [data-kind="storefront"]')).toBeVisible();
      await expect(current).toHaveCSS('background-color', 'rgb(0, 82, 217)');
      await expect(current.locator('.identity-option-icon')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(current.locator('.identity-name')).toHaveCSS('color', 'rgb(255, 255, 255)');
      await expect(current.locator('.identity-type')).toHaveCSS('color', 'rgb(228, 241, 255)');
      await expect(current.locator('.identity-current-check')).toHaveCSS('color', 'rgb(255, 255, 255)');
      const iconBox = await current.locator('.identity-glyph').boundingBox();
      expect(iconBox!.width).toBe(20);
      expect(iconBox!.height).toBe(20);
      expect(currentBox!.height).toBe(68);
      const brandBox = await page.locator('.identity-brand').boundingBox();
      const triggerBox = await page.locator('.brand-context-select').boundingBox();
      expect(triggerBox!.x - brandBox!.x - brandBox!.width).toBeLessThanOrEqual(48);
      const panel = page.locator('.zdm-identity-popup');
      await expect
        .poll(async () => {
          const box = await panel.boundingBox();
          return Math.abs(box!.x - triggerBox!.x - 48);
        })
        .toBeLessThanOrEqual(2);
      const panelBox = await panel.boundingBox();
      expect(Math.abs(panelBox!.y - triggerBox!.y - triggerBox!.height - 4)).toBeLessThanOrEqual(2);
      expect(panelBox!.width).toBe(316);
      await expect(panel.locator('.identity-panel-heading')).toHaveCSS('height', '44px');
      const arrowBox = await page.locator('.identity-toggle').boundingBox();
      const currentNameBox = await page.locator('.brand-context-label .identity-name').boundingBox();
      expect(
        Math.abs(arrowBox!.y + arrowBox!.height / 2 - currentNameBox!.y - currentNameBox!.height / 2),
      ).toBeLessThanOrEqual(1);
      expect(arrowBox!.x - currentNameBox!.x - currentNameBox!.width).toBe(16);
      const actualShadow = await panel.evaluate((element) => getComputedStyle(element).boxShadow);
      // Compare the approved mockup shadow using normalized browser color formatting.
      const expectedShadow = await panel.evaluate((element) => {
        const probe = document.createElement('div');
        probe.style.boxShadow = 'var(--td-shadow-2)';
        element.appendChild(probe);
        const result = getComputedStyle(probe).boxShadow;
        probe.remove();
        return result;
      });
      expect(actualShadow).toBe(expectedShadow);
      await expect(option.locator('.identity-name')).toHaveCSS('font-size', '14px');
      await expect(option.locator('.identity-type')).toHaveCSS('font-size', '12px');
    }
  });
}

for (const platformIdentityType of ['platform_admin', 'employee']) {
  test(`switches among platform, partner, suppliers and factory for ${platformIdentityType}`, async ({ page }) => {
    await installAdminApiMocks(page);
    const contexts = [
      { identityId: 21, identityType: platformIdentityType, clientCode: 'admin', tenantId: null, storeId: null },
      {
        identityId: 22,
        identityType: 'tenant_admin',
        clientCode: 'admin',
        tenantId: 1,
        tenantName: '测试租户',
        storeId: null,
      },
      {
        identityId: 23,
        identityType: 'store_admin',
        clientCode: 'admin',
        tenantId: 1,
        tenantName: '测试租户',
        storeId: 1,
        storeName: '测试城市合伙人门店',
        storeType: 'cityPartner',
      },
      ...[
        { storeType: 'slabSupplier', storeName: '测试大板供应商' },
        { storeType: 'finishedSupplier', storeName: '测试成品供应商' },
        { storeType: 'factory', storeName: '测试工厂' },
      ].map((store, index) => ({
        identityId: 24 + index,
        identityType: 'store_admin',
        clientCode: 'admin',
        tenantId: 2 + index,
        tenantName: `测试经营主体${index}`,
        storeId: 2 + index,
        ...store,
      })),
    ];
    const user = {
      id: 2,
      name: '多身份测试账号',
      phone: '15900000001',
      roles: ['SUPER_ADMIN'],
      permissions: ['all'],
      dataPermission: 'all',
    };
    const switchedIds: number[] = [];
    await page.route('**/api/admin/auth/contexts', (route) => route.fulfill({ json: { code: 0, data: contexts } }));
    await page.route('**/api/admin/auth/switch-identity', async (route) => {
      const identityId = route.request().postDataJSON().identityId;
      switchedIds.push(identityId);
      const context = contexts.find((entry) => entry.identityId === identityId);
      await route.fulfill({
        json: { code: 0, data: { token: 'mock-dual-identity-token', user: { ...user, ...context } } },
      });
    });
    await page.addInitScript(
      (initialUser) => {
        if (!window.localStorage.getItem('zdm-admin-token')) {
          window.localStorage.setItem('zdm-admin-token', 'mock-dual-identity-token');
          window.localStorage.setItem('zdm-admin-user', JSON.stringify(initialUser));
        }
      },
      { ...user, ...contexts[2] },
    );
    await page.goto(productWarehouseUrl('/dashboard'));
    for (const [label, type] of [
      ['运营管理平台', '运营端'],
      ['测试大板供应商', '门店端 · 大板供应商'],
      ['测试成品供应商', '门店端 · 成品供应商'],
      ['测试工厂', '门店端 · 工厂'],
      ['测试城市合伙人门店', '门店端 · 合伙人门店'],
    ]) {
      await page.locator('.brand-context-select').click();
      await expect(page.getByText('测试租户', { exact: true })).toHaveCount(0);
      const section = page.locator('.t-select-option').filter({ has: page.locator('.identity-section-start') });
      const sectionBox = await section.boundingBox();
      const precedingBox = await section.locator('xpath=preceding-sibling::li[1]').boundingBox();
      expect(sectionBox!.y - precedingBox!.y - precedingBox!.height).toBe(0);
      await expect(section).toHaveCSS('border-top-width', '1px');
      await expect(section).toHaveCSS('border-top-style', 'solid');
      if (platformIdentityType === 'platform_admin' && label === '运营管理平台') {
        await expect(page.locator('.identity-option-icon [data-kind="chart-line-board"]')).toBeVisible();
        await expect(page.locator('.identity-option-icon [data-kind="city"]')).toBeVisible();
        await expect(page.locator('.identity-toggle')).toBeVisible();
        const displayedName = page.locator('.brand-context-label .identity-name');
        expect(await displayedName.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await page.screenshot({
          path: test.info().outputPath('identity-switcher.png'),
          animations: 'disabled',
          clip: { x: 0, y: 0, width: 900, height: 600 },
        });
      }
      // Identity switching starts one full document navigation; subscribe before clicking.
      await Promise.all([page.waitForEvent('load'), page.getByText(label, { exact: true }).click()]);
      await expect(page.locator('.brand-context-label .identity-name')).toHaveText(label);
      await expect(page.locator('.brand-context-label .identity-type')).toHaveText(type);
      const icon = type.includes('工厂') ? 'city' : type.startsWith('门店端') ? 'storefront' : 'chart-line-board';
      await expect(page.locator(`.identity-trigger-icon [data-kind="${icon}"]`)).toBeVisible();
      await expect(page.locator('.top-nav .t-tag')).toHaveCount(0);
      const nameBox = await page.locator('.brand-context-label .identity-name').boundingBox();
      const typeBox = await page.locator('.brand-context-label .identity-type').boundingBox();
      expect(typeBox!.y).toBeGreaterThanOrEqual(nameBox!.y + nameBox!.height);
      const inputBox = await page.locator('.identity-context-input').boundingBox();
      expect(typeBox!.y + typeBox!.height).toBeLessThanOrEqual(inputBox!.y + inputBox!.height);
    }
    expect(switchedIds).toEqual([21, 24, 25, 26, 23]);
  });
}

test('login validates each field on blur and clears only the edited error', async ({ page }) => {
  await page.goto(productWarehouseUrl('/login'));
  const phone = page.getByPlaceholder('请输入手机号');
  const code = page.getByPlaceholder('请输入验证码');
  const phoneError = page.locator('.t-form-item__phone .t-input__extra');
  const codeError = page.locator('.t-form-item__verifyCode .t-input__extra');

  await phone.fill('159');
  await expect(phoneError).not.toBeVisible();
  await code.fill('12');
  await expect(phoneError).toHaveText('请输入正确的11位手机号');
  await expect(codeError).not.toBeVisible();
  await phone.focus();
  await expect(codeError).toHaveText('请输入6位数字验证码');
  await phone.fill('1590');
  await expect(phoneError).not.toBeVisible();
  await expect(codeError).toHaveText('请输入6位数字验证码');
  await code.fill('123');
  await expect(codeError).not.toBeVisible();
  await expect(page.locator('.zdm-admin-feedback')).toHaveCount(0);
});

test('requesting a code validates only the phone and starts the countdown only for a valid number', async ({ page }) => {
  await page.goto(productWarehouseUrl('/login'));
  const phone = page.getByPlaceholder('请输入手机号');
  const send = page.getByRole('button', { name: '获取验证码' });
  await phone.fill('12345678901');
  await send.click();
  await expect(send).toBeEnabled();
  await expect(page.locator('.t-form-item__phone')).toContainText('请输入正确的11位手机号');
  await expect(page.locator('.t-form-item__verifyCode')).not.toHaveClass(/t-is-error/);
  await expect(page.locator('.zdm-admin-feedback')).toHaveText('表单校验未通过，请检查标红字段');
  await phone.fill('15900000001');
  await send.click();
  await expect(page.getByRole('button', { name: /^\d+s$/ })).toBeDisabled();
  await expect(page.locator('.t-form-item__verifyCode .t-input__extra')).not.toBeVisible();
});

test('login blocks either invalid field and places a rejected code under its input', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/admin/auth/login', async (route) => {
    requests++;
    await route.fulfill({
      status: 400,
      json: { code: 400, message: '验证码错误', fieldErrors: [{ field: 'verifyCode', message: '验证码错误' }] },
    });
  });
  await page.goto(productWarehouseUrl('/login'));
  const phone = page.getByPlaceholder('请输入手机号');
  const code = page.getByPlaceholder('请输入验证码');
  const submit = page.getByRole('button', { name: '登录', exact: true });
  await phone.fill('159');
  await code.fill('123456');
  await submit.click();
  await expect(page.locator('.t-form-item__phone')).toContainText('请输入正确的11位手机号');
  await phone.fill('15900000001');
  await code.fill('123');
  await code.press('Enter');
  await expect(page.locator('.t-form-item__verifyCode')).toContainText('请输入6位数字验证码');
  expect(requests).toBe(0);

  await code.fill('123456');
  await submit.click();
  await expect(page.locator('.t-form-item__verifyCode')).toContainText('验证码错误');
  expect(requests).toBe(1);
  await expect(page).toHaveURL(/\/login$/);
  await code.fill('12345');
  await expect(page.locator('.t-form-item__verifyCode .t-input__extra')).not.toBeVisible();
});

test('submit validation uses one summary and both inline errors without sending a login request', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/admin/auth/login', async (route) => {
    requests++;
    await route.fulfill({ json: { code: 400, message: '不应提交空表单' } });
  });
  await page.goto(productWarehouseUrl('/login'));
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('.zdm-admin-feedback')).toHaveText('表单校验未通过，请检查标红字段');
  for (const field of ['phone', 'verifyCode']) {
    const item = page.locator(`.t-form-item__${field}`);
    const color = await item.locator('.t-input__extra').evaluate((element) => getComputedStyle(element).color);
    await expect(item.locator('.t-input')).toHaveCSS('border-top-color', color);
  }
  await expect(page.locator('.t-form-item__phone')).toContainText('请输入手机号');
  await expect(page.locator('.t-form-item__verifyCode')).toContainText('请输入验证码');
  expect(requests).toBe(0);
  await expect(page).toHaveURL(/\/login$/);
});

test('two-line identity selection retains the current identity and permissions after a failed switch', async ({
  page,
}) => {
  await installAdminApiMocks(page);
  const user = {
    id: 1,
    identityId: 11,
    identityType: 'store_admin',
    tenantId: 1,
    storeId: 1,
    storeName: '杭州体验门店',
    storeType: 'cityPartner',
    name: '测试用户',
    phone: '15900000001',
    roles: ['SUPER_ADMIN'],
    permissions: ['all'],
    dataPermission: 'all',
  };
  const contexts = [
    {
      identityId: 11,
      identityType: 'store_admin',
      tenantId: 1,
      storeId: 1,
      storeName: '杭州体验门店',
      storeType: 'cityPartner',
    },
    {
      identityId: 12,
      identityType: 'store_admin',
      tenantId: 1,
      storeId: 2,
      storeName: '测试工厂',
      storeType: 'factory',
    },
  ];
  await page.route('**/api/admin/auth/contexts', (route) => route.fulfill({ json: { code: 0, data: contexts } }));
  const writes: number[] = [];
  let releaseSwitch!: () => void;
  const pendingSwitch = new Promise<void>((resolve) => {
    releaseSwitch = resolve;
  });
  await page.route('**/api/admin/auth/switch-identity', async (route) => {
    writes.push(route.request().postDataJSON().identityId);
    await pendingSwitch;
    return route.fulfill({ status: 400, json: { code: 400, message: '模拟切换失败', data: null } });
  });
  await page.addInitScript((initial) => {
    localStorage.setItem('zdm-admin-token', 'identity-layout-token');
    localStorage.setItem('zdm-admin-user', JSON.stringify(initial));
  }, user);
  await page.goto(productWarehouseUrl('/dashboard'));
  await page.locator('.brand-context-select').click();
  await page.locator('.t-select-option').filter({ hasText: '测试工厂' }).click();
  try {
    await expect(page.locator('.brand-context-select[aria-busy="true"]')).toBeVisible();
    await expect(page.locator('.brand-context-select .t-loading')).toHaveCount(1);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zdm-admin-user')!).identityId)).toBe(11);
  } finally {
    releaseSwitch();
  }
  await expect(page.getByText('模拟切换失败', { exact: true })).toBeVisible();
  expect(writes).toEqual([12]);
  await expect(page.locator('.brand-context-label .identity-name')).toHaveText('杭州体验门店');
  await expect(page.locator('.brand-context-label .identity-type')).toHaveText('门店端 · 合伙人门店');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zdm-admin-user')!))).toEqual(user);
  await page.locator('.brand-context-select').click();
  const current = page.locator('.t-select-option').filter({ hasText: '杭州体验门店' });
  await expect(current).toHaveClass(/t-is-selected/);
  await expect(current.locator('.identity-current-check')).toBeVisible();
  await expect(page.locator('.t-select-option .identity-current-check')).toHaveCount(1);
});

for (const storeCount of [1, 2, 0]) {
  test(`identity layout stays stable for long names with ${storeCount || 'failed'} contexts`, async ({ page }) => {
    await installAdminApiMocks(page);
    const longName = '杭州旗舰石材家居体验门店超长名称用于验证完整身份信息展示';
    const user = {
      id: 1,
      identityId: 11,
      identityType: 'store_admin',
      tenantId: 1,
      storeId: 1,
      storeName: longName,
      storeType: 'cityPartner',
      name: '测试用户',
      phone: '15900000001',
      roles: ['SUPER_ADMIN'],
      permissions: ['all'],
      dataPermission: 'all',
    };
    const contexts = Array.from({ length: storeCount }, (_, index) => ({
      ...user,
      identityId: 11 + index,
      storeId: 1 + index,
    }));
    let releaseContexts!: () => void;
    const pending = new Promise<void>((resolve) => { releaseContexts = resolve; });
    await page.route('**/api/admin/auth/contexts', async (route) => {
      await pending;
      if (!storeCount) return route.fulfill({ status: 500, json: { code: 500, message: '加载失败' } });
      await route.fulfill({ json: { code: 0, data: contexts } });
    });
    await page.addInitScript((initial) => {
      localStorage.setItem('zdm-admin-token', 'long-name-token');
      localStorage.setItem('zdm-admin-user', JSON.stringify(initial));
    }, user);
    await page.setViewportSize({ width: 1000, height: 780 });
    await page.goto(productWarehouseUrl('/dashboard'));
    const title = page.locator('.identity-context .identity-name');
    await expect(title).toHaveAttribute('title', longName);
    await expect(title).toHaveCSS('text-overflow', 'ellipsis');
    const context = page.locator('.identity-context');
    const layout = () => context.locator('.identity-trigger-icon, .identity-name, .identity-type').evaluateAll(
      (elements) => elements.map((element) => element.getBoundingClientRect().toJSON()),
    );
    await expect(context).toHaveAttribute('aria-busy', 'true');
    await expect(context.locator('.identity-control')).toHaveJSProperty('inert', true);
    await expect(context.locator('.identity-toggle')).toBeHidden();
    await expect(context.locator('.identity-type')).toHaveText('门店端 · 合伙人门店');
    const before = await layout();
    expect(before).toHaveLength(3);
    releaseContexts();
    await expect(context).toHaveAttribute('aria-busy', 'false');
    await expect(context.locator('.identity-control')).toHaveJSProperty('inert', storeCount !== 2);
    await expect(title).toHaveText(longName);
    expect(await layout()).toEqual(before);
    const contextBox = await context.boundingBox();
    const textBox = await title.boundingBox();
    expect(textBox!.x + textBox!.width).toBeLessThanOrEqual(contextBox!.x + contextBox!.width);
    if (storeCount === 2) {
      await page.locator('.brand-context-select').click();
      const arrowBox = await page.locator('.identity-toggle').boundingBox();
      expect(arrowBox!.x + arrowBox!.width).toBeLessThanOrEqual(contextBox!.x + contextBox!.width);
      await expect(page.locator('.identity-context-input')).toHaveCSS('outline-style', 'none');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(page.locator('.identity-context-input')).toHaveCSS('outline-style', 'solid');
    }
  });
}

test('long account and role names fit alongside a scrollable identity list', async ({ page }) => {
  await installAdminApiMocks(page);
  const user = {
    id: 1, name: '华东区域杭州旗舰门店联合运营负责人', phone: '15900000001',
    roles: ['OPERATION_MANAGER', 'STORE_MANAGER'],
    roleNames: ['华东区域运营负责人', '门店销售及供应链协同管理员'],
    permissions: ['all'], dataPermission: 'all',
  };
  const contexts = Array.from({ length: 14 }, (_, i) => ({
    identityId: 10 + i, identityType: 'store_admin', tenantId: 1,
    storeId: i + 1, storeName: '杭州体验门店' + (i + 1), storeType: 'cityPartner',
  }));
  await page.route('**/api/admin/auth/contexts', route => route.fulfill({ json: { code: 0, data: contexts } }));
  await page.route('**/api/admin/auth/switch-identity', route => {
    const target = contexts.find(item => item.identityId === route.request().postDataJSON().identityId);
    return route.fulfill({ json: { code: 0, data: { token: 'many-stores', user: { ...user, ...target } } } });
  });
  await page.addInitScript(initial => {
    if (!localStorage.getItem('zdm-admin-token')) {
      localStorage.setItem('zdm-admin-token', 'many-stores');
      localStorage.setItem('zdm-admin-user', JSON.stringify(initial));
    }
  }, { ...user, ...contexts[0] });
  await page.setViewportSize({ width: 1000, height: 640 });
  await page.goto(productWarehouseUrl('/dashboard'));
  const account = page.locator('.top-actions');
  await expect(account.locator('.user-name')).toHaveAttribute('title', user.name);
  await expect(account.locator('.user-role')).toHaveAttribute('title', user.roleNames.join('、'));
  await expect(account.locator('.user-role')).toHaveCSS('text-overflow', 'ellipsis');
  await expect(account.getByRole('button', { name: '退出登录' })).toBeInViewport({ ratio: 1 });
  const trigger = page.locator('.brand-context-select');
  const box = await trigger.boundingBox();
  expect((await account.boundingBox())!.x).toBeGreaterThan(box!.x + box!.width);
  await trigger.click();
  const last = page.locator('.zdm-identity-popup .t-select-option').last();
  await expect(last).toContainText('杭州体验门店14');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.identity-panel-heading')).toBeInViewport({ ratio: 1 });
  await Promise.all([page.waitForEvent('load'), last.click()]);
  await expect(trigger.locator('.identity-name')).toHaveText('杭州体验门店14');
});
