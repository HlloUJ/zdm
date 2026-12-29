import { checkLoadingOnClick } from './button-loading';
import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import type { CenterProduct, CenterCategory, CenterSku } from '../../src/services/storeSelectionCenter';
const productImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6bEAAAAASUVORK5CYII=';
const ok = (data: unknown) => ({ code: 0, message: 'ok', data });
async function fixture(
  page: Page,
  options: {
    singlePermission?: boolean;
    basket?: boolean | 'large';
    basketRow?: (product: CenterProduct, index: number) => Partial<CenterProduct>;
    basketDetailMissing?: (product: CenterProduct) => boolean;
    catalogCount?: number;
    racingColleague?: { productId: number; name: string };
    media?: 'image' | 'video' | 'both';
    longNames?: boolean;
    categoryName?: string;
    longSalesHeaders?: boolean;
    longSingleSpec?: boolean;
    singleSpecs?: boolean;
    detailSkus?: CenterSku[];
    descriptionMedia?: 'image' | 'video';
    thumbnailRatios?: boolean;
    beforeDetailResponse?: () => Promise<void>;
    failMutation?: 'add' | 'remove' | 'join';
  } = {},
) {
  await page.addInitScript(() => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 7,
        name: '员工',
        tenantId: 1,
        storeId: 2,
        clientCode: 'admin',
        storeType: 'cityPartner',
        roles: ['STORE_ADMIN'],
        permissions: ['store.finished-stock-management.select'],
        dataPermission: 'all',
      }),
    );
  });
  const large = options.basket === 'large';
  const rows: CenterProduct[] = Array.from({ length: large ? 53 : (options.catalogCount ?? 31) }, (_, i) => ({
    type: large ? (i < 51 ? 'finished' : 'accessory') : (i % 2 ? 'accessory' : 'finished'),
    id: i + 1,
    name:
      options.longNames && i === 0
        ? '多行超长商品名称用于确认加入清单按钮始终在卡片右下角且不遮挡文字'
        : i % 2
          ? '金属桌脚'
          : '岩板餐桌',
    sourceCreatedAt: '2026-01-01T00:00:00',
    imageUrl: options.media === 'both' ? productImage : null,
    priceMin: 10,
    priceMax: 20,
    soldOut: i === 4,
    addedToStore: i === 6,
    inSelection: false,
    selectedByName: null,
    canAdd: i !== 4 && i !== 6 && (!options.singlePermission || i % 2 === 0),
    reasons: [],
    selectionId: i + 100,
    addedAt: null,
  }));
  let selection: CenterProduct[] = options.basket ? rows.slice(0, large ? 53 : 12).map((r) => ({ ...r, inSelection: true })) : [];
  const basketProduct = (product: CenterProduct, index: number) => ({
    ...product, ...options.basketRow?.(product, index),
  });
  let colleagueSelected = false;
  function project(row: CenterProduct): CenterProduct {
    const mine = selection.some((item) => item.id === row.id && item.type === row.type);
    const colleague = colleagueSelected && options.racingColleague?.productId === row.id ? options.racingColleague.name : null;
    return {
      ...row, inSelection: mine || Boolean(colleague), selectedByName: mine ? null : colleague,
      selectionId: mine ? row.selectionId : null, canAdd: row.canAdd && !colleague,
    };
  }
  const requests: { path: string; body: unknown }[] = [];
  await page.route('**/api/admin/store-product-center/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.split('/store-product-center')[1];
    if (req.method() !== 'GET') requests.push({ path, body: req.postData() ? req.postDataJSON() : null });
    if (
      (options.failMutation === 'add' && path === '/selection' && req.method() === 'POST') ||
      (options.failMutation === 'remove' && req.method() === 'DELETE') ||
      (options.failMutation === 'join' && path === '/join-batches')
    )
      return route.fulfill({ status: 500, json: { code: 500, message: '操作失败测试' } });
    if (path === '/context')
      return route.fulfill({
        json: ok({
          key: '1:2:7',
          storeName: '真实接口门店',
          maintain: { finished: true, accessory: !options.singlePermission },
        }),
      });
    if (path === '/categories')
      return route.fulfill({
        json: ok([
          { id: 1, parentId: null, name: '桌类', type: 'finished' },
          { id: 2, parentId: 1, name: '餐桌', type: 'finished' },
          { id: 3, parentId: 2, name: '岩板', type: 'finished' },
          { id: 4, parentId: 3, name: '白色', type: 'finished' },
          { id: 5, parentId: null, name: '桌脚', type: 'accessory' },
        ]),
      });
    if (path === '/products') {
      const types = url.searchParams.get('types')?.split(',') ?? [],
        states = url.searchParams.get('states')?.split(',') ?? [],
        keyword = url.searchParams.get('keyword') || '';
      const filtered = rows
        .filter(
          (r) =>
            (!types.length || types.includes(r.type)) &&
            (!states.length || states.length === 2 || states.includes(r.addedToStore ? 'added' : 'unadded')) &&
            r.name.includes(keyword) &&
            (!url.searchParams.has('categoryId') || r.type === url.searchParams.get('categoryType')),
        )
        .map(project);
      const pageNum = Number(url.searchParams.get('page')),
        size = Number(url.searchParams.get('pageSize'));
      return route.fulfill({
        json: ok({
          records: filtered.slice((pageNum - 1) * size, pageNum * size),
          total: filtered.length,
          page: pageNum,
          pageSize: size,
        }),
      });
    }
    const selectionDetail = path.match(/^\/selection\/(\d+)\/detail$/);
    if (path.startsWith('/products/') || selectionDetail) {
      let product: CenterProduct;
      if (selectionDetail) {
        const row = selection.find((item) => item.selectionId === Number(selectionDetail[1]));
        if (!row) return route.fulfill({ status: 400, json: { code: 400, message: '清单记录不存在或无权操作' } });
        product = basketProduct(row, selection.filter((item) => item.type === row.type).indexOf(row));
        if (options.basketDetailMissing?.(product)) {
          return route.fulfill({
            status: 400, headers: { 'X-Zdm-Operation-Blocked': 'true' },
            json: { code: 400, message: '该商品已删除，无法查看详情' },
          });
        }
      } else {
        product = project(rows.find((r) => r.id === Number(path.split('/').pop()))!);
      }
      await options.beforeDetailResponse?.();
      return route.fulfill({
        json: ok({
          product: { ...product, categoryId: product.type === 'accessory' ? 5 : 4 },
          information: {
            name: product.name,
            categoryName: options.categoryName ?? '桌类 / 餐桌 / 岩板 / 白色',
            totalStock: 0,
            imageUrls:
              options.media === 'video'
                ? []
                : options.thumbnailRatios
                  ? [160, 40].map(
                      (width) =>
                        `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${200 - width}"><rect width="100%" height="100%" fill="blue"/></svg>`)}`,
                    )
                  : options.media
                    ? [productImage]
                    : [],
            videoUrl: options.media === 'video' || options.media === 'both' ? '/selection-test.webm' : null,
            detail:
              options.descriptionMedia === 'image'
                ? '<img src="/description.png" />'
                : options.descriptionMedia === 'video'
                  ? '<video src="/description.webm"></video>'
                  : '',
            attributes: Array.from({ length: 24 }, (_, i) => ({
              attributeId: i + 1,
              attributeName: `属性${i + 1}`,
              value: String(i),
            })),
            attributeNames: {
              color: options.longSalesHeaders ? '非常完整的商品颜色销售属性标题' : '颜色',
              size: options.longSalesHeaders ? '商品实际规格尺寸及适配范围标题' : '尺寸',
            },
            specDimensions: [
              { key: 'color', name: '颜色', values: ['白', '黑'] },
              { key: 'size', name: '尺寸', values: ['小', '大'] },
            ],
            skus: options.detailSkus ?? [
              {
                skuId: 1,
                label: options.longSingleSpec ? '超长完整商品规格内容'.repeat(18) : '实际规格',
                stock: 0,
                partnerPrice: 10,
                displayMode: options.longSingleSpec || options.singleSpecs ? 'single' : 'layered',
                salesAttributes: { color: '白', size: '小' },
              },
              {
                skuId: 2,
                label: options.longSingleSpec ? '超长完整商品规格内容'.repeat(18) : '实际规格',
                stock: 2,
                partnerPrice: 20,
                displayMode: options.longSingleSpec || options.singleSpecs ? 'single' : 'layered',
                salesAttributes: { color: '白', size: '大' },
              },
            ],
          },
        }),
      });
    }
    if (path === '/selection' && req.method() === 'POST') {
      const body = req.postDataJSON();
      if (options.racingColleague?.productId === body.productId) {
        colleagueSelected = true;
        return route.fulfill({ json: ok(false) });
      }
      selection.push({ ...rows.find((r) => r.id === body.productId && r.type === body.type)!, inSelection: true });
      return route.fulfill({ json: ok(true) });
    }
    if (path.startsWith('/selection/') && req.method() === 'DELETE') {
      selection = selection.filter((r) => r.selectionId !== Number(path.split('/').pop()));
      return route.fulfill({ json: ok(true) });
    }
    if (path === '/selection') {
      const items = selection.filter((r) => r.type === url.searchParams.get('type')),
        size = Number(url.searchParams.get('pageSize')),
        pageNum = Number(url.searchParams.get('page'));
      return route.fulfill({
        json: ok({
          page: {
            records: items.map(basketProduct).slice((pageNum - 1) * size, pageNum * size),
            total: items.length,
            page: pageNum,
            pageSize: size,
          },
          counts: {
            finished: selection.filter((r) => r.type === 'finished').length,
            accessory: selection.filter((r) => r.type === 'accessory').length,
          },
        }),
      });
    }
    if (path === '/join-batches') {
      const total = selection.length,
        last = selection.at(-1)!;
      selection = [{ ...last, addedToStore: true, canAdd: false, reasons: ['该商品已加入门店，请勿重复添加。'] }];
      return route.fulfill({
        json: ok({
          id: 1,
          status: 'completed',
          total,
          successCount: total - 1,
          failureCount: 1,
          failures: [
            {
              type: last.type,
              productId: last.id,
              name: last.name,
              code: 'ALREADY_IN_STORE',
              reason: '该商品已加入门店，请勿重复添加。',
            },
          ],
        }),
      });
    }
    return route.fulfill({ json: ok([]) });
  });
  return requests;
}

test('real query parameters, literal name search, type filters and category clear', async ({ page }) => {
  await fixture(page);
  await page.goto('/store/selection-center');
  await expect(page.getByText('真实接口门店')).toBeVisible();
  await expect(page.locator('.product-card')).toHaveCount(20);
  await page.getByPlaceholder('请输入商品名称').fill('1');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await expect(page.locator('.product-card')).toHaveCount(0);
  await page.getByPlaceholder('请输入商品名称').fill('岩板');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await expect(page.locator('.product-card')).toHaveCount(15);
  await page.getByRole('button', { name: '商品分类', exact: true }).hover();
  await page.locator('.selection-category-panel').getByRole('button', { name: '桌类', exact: true }).click();
  await expect(page.getByRole('button', { name: '清除分类' })).toBeVisible();
  await page.getByRole('button', { name: '清除分类' }).click();
  await expect(page.getByRole('button', { name: '清除分类' })).toHaveCount(0);
});

test('dynamic details retain SKU grouping and scroll independently from background', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 1361, height: 600 });
  await page.goto('/store/selection-center');
  await page.locator('.product-card').first().click();
  const drawer = page.locator('.t-drawer--open');
  await expect(drawer.getByText('属性24', { exact: true })).toBeVisible();
  await expect(drawer.getByText('指导价', { exact: true })).toHaveCount(0);
  await expect(drawer.locator('.t-table tbody tr')).toHaveCount(2);
  const before = await page.evaluate(() => scrollY);
  await drawer.locator('.t-drawer__body').hover();
  await page.mouse.wheel(0, 450);
  await expect.poll(() => drawer.locator('.t-drawer__body').evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await drawer.locator('.t-drawer__body').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await page.mouse.wheel(0, 900);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
});

test('whole basket submits across tabs and pages and reports only failed items', async ({ page }) => {
  const requests = await fixture(page, { basket: 'large' });
  await page.goto('/store/selection-center?view=basket');
  await expect(page.locator('.basket-row')).toHaveCount(10);
  await page.locator('.zdm-admin-pagination .t-pagination__pager').getByText('6', { exact: true }).click();
  await expect(page.locator('.basket-row')).toHaveCount(1);
  await page.getByRole('button', { name: '加入门店', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible');
  await expect(dialog).toContainText('本次加入 53 件商品，成功 52 件，失败 1 件');
  await expect(dialog.locator('tbody tr')).toHaveCount(1);
  await expect(dialog).toContainText('该商品已加入门店，请勿重复添加。');
  await dialog.getByRole('button', { name: '我知道了', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.summary-total')).toContainText('1');
  await page.locator('.selection-tabs').getByText('配件（1）', { exact: true }).click();
  const remaining = page.locator('.basket-row');
  await expect(remaining).toHaveCount(1);
  await expect(remaining.getByText('移除', { exact: true })).toBeVisible();
  const joins = requests.filter((r) => r.path === '/join-batches');
  expect(joins).toHaveLength(1);
  expect(joins[0].body).toMatchObject({ context: '1:2:7' });
});

test('unmaintainable type stays browsable with its add control disabled', async ({ page }) => {
  await fixture(page, { singlePermission: true });
  await page.goto('/store/selection-center');
  const accessory = page.locator('.product-card').filter({ hasText: '金属桌脚' }).first();
  await expect(accessory.getByText('无配件维护权限')).toBeVisible();
  await expect(accessory.getByRole('button', { name: '加入清单', exact: true })).toBeDisabled();
  await expect(
    page.locator('.product-card').first().getByRole('button', { name: '加入清单', exact: true }),
  ).toBeEnabled();
});

for (const media of ['image', 'video', 'both'] as const) {
  test('detail media mode ' + media, async ({ page }) => {
    await fixture(page, { media });
    await page.route('**/selection-test.webm', (r) =>
      r.fulfill({
        contentType: 'video/webm',
        path: fileURLToPath(new URL('./fixtures/portrait-preview.webm', import.meta.url)),
      }),
    );
    await page.goto('/store/selection-center');
    await page.locator('.product-card').first().click();
    const drawer = page.locator('.t-drawer--open');
    const videoButton = drawer.getByLabel('播放商品视频', { exact: true });
    const cover = videoButton.locator('video');
    if (media === 'image') {
      await expect(drawer.locator('.media-stage > img')).toHaveCount(1);
      await expect(videoButton).toHaveCount(0);
    } else {
      await expect(drawer.locator('.media-stage > video')).toHaveAttribute('autoplay', '');
      await expect(drawer.locator('.media-stage > video')).toHaveJSProperty('muted', true);
      await expect(cover).toHaveAttribute('src', '/selection-test.webm');
      await expect.poll(() => cover.evaluate((el: HTMLVideoElement) => el.readyState)).toBeGreaterThanOrEqual(2);
      await expect(cover).toHaveJSProperty('paused', true);
      await expect(cover).toHaveJSProperty('currentTime', 0);
    }
    await expect(drawer.locator('.t-radio-group')).toHaveCount(media === 'both' ? 1 : 0);
    if (media === 'both') {
      await drawer.getByText('图集', { exact: true }).click();
      await expect(drawer.locator('.media-stage > img')).toHaveCount(1);
      await expect(cover).toBeVisible();
      await videoButton.click();
      await expect(drawer.locator('.media-stage > video')).toHaveAttribute('src', '/selection-test.webm');
      await expect(cover).toHaveJSProperty('currentTime', 0);
    }
  });
}
test('identity storage change clears old scope without submitting it to the new store', async ({ page }) => {
  const requests = await fixture(page, { basket: true });
  await page.goto('/store/selection-center?view=basket');
  await expect(page.locator('.basket-row')).toHaveCount(6);
  await page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
    localStorage.setItem('zdm-admin-user', JSON.stringify({ ...user, storeId: 99 }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'zdm-admin-user' }));
  });
  await expect(page.locator('.basket-row')).toHaveCount(0);
  await expect(page.locator('.t-alert')).toContainText('当前身份或门店已变更，请重新打开选品中心');
  await page.locator('.t-alert').getByRole('button', { name: '重试' }).click();
  await expect(page.locator('.basket-row')).toHaveCount(0);
  await expect(page.locator('.t-alert')).toContainText('当前身份或门店已变更，请重新打开选品中心');
  expect(requests.filter((r) => r.path === '/join-batches')).toHaveLength(0);
});
const basketViewports = [{ width: 1440, height: 900 }, { width: 640, height: 800 }];

async function expectBasketBottom(page: Page, height: number, background: string) {
  const shell = page.locator('#selection-center-app');
  await expect(shell).toHaveCSS('background-color', background);
  await expect.poll(() => shell.evaluate((element) => {
    const { clientWidth, clientHeight } = document.documentElement;
    const edge = document.elementFromPoint(2, clientHeight - 1);
    return {
      bottom: Math.round(element.getBoundingClientRect().bottom),
      coversLastPixel: element.contains(document.elementFromPoint(clientWidth / 2, clientHeight - 1)),
      edgeColor: edge && getComputedStyle(edge).backgroundColor,
    };
  })).toEqual({ bottom: height, coversLastPixel: true, edgeColor: background });
}

test('an entirely empty basket fills the viewport with its white background', async ({ page }) => {
  await fixture(page);
  await page.goto('/store/selection-center?view=basket');
  await expect(page.getByText('选品清单还是空的', { exact: true })).toBeVisible();
  for (const viewport of basketViewports) {
    await page.setViewportSize(viewport);
    await expectBasketBottom(page, viewport.height, 'rgb(255, 255, 255)');
  }
});

test('a one-item basket fills the viewport in both the populated and empty product type', async ({ page }) => {
  const writes = await fixture(page, { basket: true, catalogCount: 1 });
  await page.goto('/store/selection-center?view=basket');
  await expect(page.locator('.basket-row')).toHaveCount(1);
  await expect(page.locator('.summary-total')).toContainText('1');
  for (const [label, rowCount] of [['成品现货（1）', 1], ['配件（0）', 0]] as const) {
    await page.getByText(label, { exact: true }).click();
    await expect(page.locator('.basket-row')).toHaveCount(rowCount);
    for (const viewport of basketViewports) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      // 方案 01 的清单底色为 34% 品牌浅蓝与 66% 浅灰。
      await expectBasketBottom(page, viewport.height, 'color(srgb 0.951608 0.952941 0.968941)');
      await expect(page.locator('.selection-panel')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    }
  }
  expect(writes).toHaveLength(0);
});

test('empty type hides headings and pagination while other type stays in summary', async ({ page }) => {
  await fixture(page, { basket: true });
  await page.goto('/store/selection-center?view=basket');
  for (let i = 0; i < 6; i++) {
    await page.locator('.basket-row').first().getByText('移除', { exact: true }).click();
    await expect(page.locator('.summary-total')).toContainText(String(11 - i));
  }
  await expect(page.locator('.basket-columns')).toHaveCount(0);
  await expect(page.locator('.zdm-admin-pagination')).toHaveCount(0);
  await expect(page.getByText('尚未选择该类型商品', { exact: true })).toBeVisible();
  await expect(page.locator('.summary-total')).toContainText('6');
});

for (const width of [1440, 1024, 640]) {
  test(`search and category controls remain pinned and usable after scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await fixture(page);
    await page.goto('/store/selection-center?view=browse');
    await expect(page.locator('.product-card')).toHaveCount(20);
    const chrome = page.locator('.sticky-chrome');
    const reserve = page.locator('.chrome-reserve');
    const initialHeight = await reserve.evaluate((el) => el.getBoundingClientRect().height);
    await page.evaluate(() => window.scrollTo(0, 450));
    await expect(chrome).toHaveClass(/is-compact/);
    await expect.poll(() => chrome.evaluate((el) => el.getBoundingClientRect().top)).toBe(0);
    expect(await reserve.evaluate((el) => el.getBoundingClientRect().height)).toBeCloseTo(initialHeight, 0);
    await expect(chrome.locator('.compact-brand')).toHaveText('装选品中心');
    const search = page.getByRole('search');
    const box = await search.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await page.getByPlaceholder('请输入商品名称').fill('岩板');
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    await expect(page.locator('.product-card')).toHaveCount(15);
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    const panel = page.locator('.selection-category-panel');
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    expect(panelBox!.y).toBeGreaterThanOrEqual(box!.y + box!.height);
    await panel.getByRole('button', { name: '桌类', exact: true }).click();
    await expect(page.getByRole('button', { name: '清除分类' })).toBeVisible();
    await page.getByRole('button', { name: '清除分类' }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(chrome).not.toHaveClass(/is-compact/);
    await expect(chrome.locator('.platform-header')).toBeVisible();
  });
}

for (const width of [1440, 1024, 640]) {
  test(`long category names flow without overlap and keep their gap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    const longName = '加长名称的实木岩板餐桌分类';
    await page.route('**/api/admin/store-product-center/categories?**', (route) =>
      route.fulfill({
        json: ok([
          { id: 1, parentId: null, name: '成品餐桌根分类', type: 'finished' },
          { id: 2, parentId: 1, name: '现代风格餐桌二级分类', type: 'finished' },
          { id: 3, parentId: 2, name: '岩板三级分类', type: 'finished' },
          { id: 4, parentId: 3, name: longName, type: 'finished' },
          { id: 6, parentId: 3, name: '短类目', type: 'finished' },
          { id: 7, parentId: 3, name: '另一种中等长度分类', type: 'finished' },
          { id: 8, parentId: null, name: '浅层分类', type: 'finished' },
          { id: 9, parentId: 8, name: longName + '浅层', type: 'finished' },
          { id: 10, parentId: 8, name: '短', type: 'finished' },
        ]),
      }),
    );
    await page.goto('/store/selection-center');
    await expect(page.locator('.product-card')).toHaveCount(20);
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    const panel = page.locator('.selection-category-panel');
    await expect(panel).toBeVisible();
    const geometry = await panel.evaluate((el) => {
      const bounds = el.getBoundingClientRect();
      const buttons = [...el.querySelectorAll('.category-choice')].map((button) => {
        const rect = button.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      });
      const groups = [...el.querySelectorAll('.flat-leaves, .deep-terminal-options')].map((group) => ({
        gap: parseFloat(getComputedStyle(group).columnGap),
        boxes: [...group.children].map((child) => {
          const rect = child.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top };
        }),
      }));
      return { left: bounds.left, right: bounds.right, buttons, groups };
    });
    for (const [i, a] of geometry.buttons.entries()) {
      expect(a.left).toBeGreaterThanOrEqual(geometry.left);
      expect(a.right).toBeLessThanOrEqual(geometry.right);
      for (const b of geometry.buttons.slice(i + 1)) {
        expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
      }
    }
    for (const group of geometry.groups) {
      for (let i = 1; i < group.boxes.length; i++) {
        const a = group.boxes[i - 1],
          b = group.boxes[i];
        if (Math.abs(a.top - b.top) < 1) expect(b.left - a.right).toBeCloseTo(group.gap, 0);
      }
    }
    await panel.getByRole('button', { name: longName, exact: true }).click();
    await expect(page.getByRole('button', { name: '清除分类' })).toBeVisible();
  });
}

for (const width of [1440, 1024, 640]) {
  test(`product actions stay bottom right with mixed name lengths at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests = await fixture(page, { longNames: true });
    await page.goto('/store/selection-center');
    await expect(page.locator('.product-card')).toHaveCount(20);
    const cards = page.locator('.product-card');
    const geometry = await cards.evaluateAll((elements) =>
      elements.map((card) => {
        const box = card.getBoundingClientRect();
        const button = card.querySelector('.card-actions button')!.getBoundingClientRect();
        const price = card.querySelector('.price')!.getBoundingClientRect();
        const info = card.querySelector('.product-info')!;
        return {
          top: box.top,
          bottom: box.bottom,
          right: box.right,
          buttonBottom: button.bottom,
          buttonRight: button.right,
          buttonTop: button.top,
          priceBottom: price.bottom,
          priceRight: price.right,
          priceCenter: (price.top + price.bottom) / 2,
          buttonLeft: button.left,
          buttonCenter: (button.top + button.bottom) / 2,
          nameBottom: card.querySelector('.product-name')!.getBoundingClientRect().bottom,
          priceTop: price.top,
          paddingRight: parseFloat(getComputedStyle(info).paddingRight),
          paddingBottom: parseFloat(getComputedStyle(info).paddingBottom),
        };
      }),
    );
    for (const row of geometry) {
      expect(row.bottom - row.buttonBottom).toBeCloseTo(row.paddingBottom, 0);
      expect(row.right - row.buttonRight).toBeCloseTo(row.paddingRight, 0);
      expect(row.priceTop).toBeGreaterThanOrEqual(row.nameBottom);
      if (width === 1440) {
        expect(row.buttonLeft).toBeGreaterThan(row.priceRight);
        expect(row.buttonCenter).toBeCloseTo(row.priceCenter, 0);
      } else {
        expect(row.buttonTop).toBeGreaterThanOrEqual(row.priceBottom);
      }
    }
    const firstRow = geometry.filter((row) => Math.abs(row.top - geometry[0].top) < 1);
    expect(firstRow).toHaveLength(width === 1440 ? 6 : 3);
    for (const row of firstRow) expect(row.buttonBottom).toBeCloseTo(firstRow[0].buttonBottom, 0);
    await cards.first().getByRole('button', { name: '加入清单', exact: true }).click();
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    await expect(cards.first().getByText('已加入选品清单')).toBeVisible();
  });
}

test('loading stays centered inside the product area and disappears after the request', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await fixture(page);
  let release: () => void = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/admin/store-product-center/products?**', async (route) => {
    await pending;
    await route.fallback();
  });
  await page.goto('/store/selection-center');
  const area = page.locator('main .selection-content');
  const loading = area.locator(':scope > .t-loading--full');
  await expect(loading).toBeVisible();
  await expect(page.locator('.t-loading__fullscreen')).toHaveCount(0);
  const box = (await area.boundingBox())!;
  const overlay = (await loading.boundingBox())!;
  const search = (await page.getByRole('button', { name: '搜索', exact: true }).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(search.y + search.height);
  expect(box.height).toBeGreaterThan(0);
  for (const axis of ['x', 'y', 'width', 'height'] as const) {
    expect(overlay[axis]).toBeCloseTo(box[axis], 0);
  }
  const icon = (await loading.locator('.t-loading__gradient-conic').boundingBox())!;
  expect(icon.x + icon.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
  expect(icon.y + icon.height / 2).toBeCloseTo(box.y + box.height / 2, 0);
  release();
  await expect(loading).toBeHidden();
  await expect(page.locator('.product-card')).toHaveCount(20);
  await page.getByPlaceholder('请输入商品名称').fill('岩板');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await expect(page.locator('.product-card')).toHaveCount(15);
});

for (const width of [1440, 640]) {
  test(`detail category occupies the first full row without wrapping at ${width}px`, async ({ page }) => {
    const categoryName = Array.from({ length: 16 }, (_, i) => `完整分类路径第${i + 1}级`).join(' / ');
    await page.setViewportSize({ width, height: 900 });
    await fixture(page, { categoryName });
    await page.goto('/store/selection-center');
    await page.locator('.product-card').first().click();
    const drawer = page.locator('.t-drawer--open');
    const table = drawer.locator('.t-descriptions__body');
    const first = table.locator('tr').first();
    await expect(first.locator('td')).toHaveCount(2);
    await expect(first.locator('td').first()).toHaveText('分类');
    await expect(first.locator('td').first()).toHaveAttribute('colspan', '1');
    await expect(first.locator('td').nth(1)).toHaveAttribute('colspan', '7');
    const path = first.getByRole('region', { name: '分类路径' });
    await expect(path).toHaveText(categoryName);
    const geometry = await path.evaluate((el) => ({
      whiteSpace: getComputedStyle(el).whiteSpace,
      height: el.clientHeight,
      lineHeight: parseFloat(getComputedStyle(el).lineHeight),
      overflow: el.scrollWidth > el.clientWidth,
    }));
    expect(geometry.whiteSpace).toBe('nowrap');
    expect(geometry.height).toBeLessThanOrEqual(geometry.lineHeight + 1);
    expect(geometry.overflow).toBe(true);
    await path.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => path.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(table.locator('tr').nth(1)).toContainText('商品类型');
    await expect(drawer.getByText('属性24', { exact: true })).toBeVisible();
    expect(await drawer.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
  });
}

for (const width of [1440, 1024, 640]) {
  test(`detail drawer uses the wider responsive layout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto('/store/selection-center');
    await page.locator('.product-card').first().click();
    const drawer = page.locator('.t-drawer--open');
    await expect(drawer.getByText('基础信息', { exact: true })).toBeVisible();
    const content = drawer.locator('.t-drawer__content-wrapper');
    const layoutWidth = await page.evaluate(() => document.documentElement.getBoundingClientRect().width);
    console.log(
      'DRAWER_GEOMETRY',
      await page.evaluate(() => ({
        inner: innerWidth,
        client: document.documentElement.clientWidth,
        rect: document.documentElement.getBoundingClientRect().width,
        body: document.body.getBoundingClientRect().width,
        gutter: getComputedStyle(document.documentElement).scrollbarGutter,
        overflow: getComputedStyle(document.documentElement).overflow,
      })),
    );
    await expect.poll(async () => (await content.boundingBox())?.width).toBe(Math.min(1120, layoutWidth));
    await expect
      .poll(async () => {
        const rect = await content.boundingBox();
        return rect!.x + rect!.width;
      })
      .toBeLessThanOrEqual(width);
    const bounds = await content.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    const body = drawer.locator('.t-drawer__body');
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(drawer.getByRole('region', { name: '分类路径' })).toHaveText('桌类 / 餐桌 / 岩板 / 白色');
    await expect(drawer.locator('.t-descriptions__body tr').first().locator('td').nth(1)).toHaveAttribute(
      'colspan',
      '7',
    );
    await expect(drawer.getByText('属性24', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
  });
}

for (const width of [1440, 640]) {
  for (const productIndex of [0, 1]) {
    test(`sales specs are flat complete rows with unwrapped headers at ${width}px for product ${productIndex}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await fixture(page, { longSalesHeaders: true });
      await page.goto('/store/selection-center');
      await page.locator('.product-card').nth(productIndex).click();
      const drawer = page.locator('.t-drawer--open');
      const table = drawer.locator('.selection-sales-table');
      await table.scrollIntoViewIfNeeded();
      const rows = table.locator('tbody tr');
      await expect(rows).toHaveCount(2);
      for (const row of await rows.all()) {
        await expect(row.locator('td')).toHaveCount(4);
        await expect(row.locator('td').first()).toHaveText('白');
        expect(
          await row
            .locator('td')
            .evaluateAll((cells) =>
              cells.every(
                (cell) => (cell as HTMLTableCellElement).rowSpan === 1 && (cell as HTMLTableCellElement).colSpan === 1,
              ),
            ),
        ).toBe(true);
      }
      await expect(rows.nth(0)).toContainText('小');
      await expect(rows.nth(1)).toContainText('大');
      const headings = await table.locator('th').evaluateAll((cells) =>
        cells.map((cell) => ({
          nowrap: getComputedStyle(cell).whiteSpace,
          width: cell.clientWidth,
          contentWidth: cell.scrollWidth,
        })),
      );
      expect(headings).toHaveLength(4);
      for (const heading of headings) {
        expect(heading.nowrap).toBe('nowrap');
        expect(heading.contentWidth).toBeLessThanOrEqual(heading.width + 1);
      }
      const scroller = table.locator('.t-table__content');
      if (width === 640) {
        expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
        await scroller.hover();
        await page.mouse.wheel(900, 0);
        await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
        await expect(table.locator('th').last()).toBeInViewport();
      }
      expect(
        await drawer.locator('.t-drawer__body').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    });
  }
}

test('shows only effective specifications in the catalog response order', async ({ page }) => {
  await fixture(page, { detailSkus: [
    { skuId: 2, label: '黑 / 大', stock: 1, partnerPrice: 5000, displayMode: 'layered',
      salesAttributes: { color: '黑', size: '大' } },
    { skuId: 1, label: '白 / 小', stock: 1, partnerPrice: 4000, displayMode: 'layered',
      salesAttributes: { color: '白', size: '小' } },
  ] });
  await page.goto('/store/selection-center');
  await page.locator('.product-card').first().click();
  const rows = page.locator('.t-drawer--open .selection-sales-table tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('td')).toHaveText(['黑', '大', '¥ 5,000', '1']);
  await expect(rows.nth(1).locator('td')).toHaveText(['白', '小', '¥ 4,000', '1']);
});

for (const fails of [false, true]) {
  test(`adding from a scrolled catalog updates locally without refresh, failure=${fails}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 700 });
    await fixture(page, { failMutation: fails ? 'add' : undefined });
    const productReads: number[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === '/api/admin/store-product-center/products') productReads.push(Number(url.searchParams.get('page')));
    });
    await page.goto('/store/selection-center');
    await expect(page.locator('.product-card')).toHaveCount(20);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('.product-card')).toHaveCount(30);
    expect(productReads).toEqual([1, 2]);
    // Exercise the first card of the third row in the six-column desktop grid.
    const card = page.locator('.product-card').nth(2 * 6);
    const button = card.getByRole('button', { name: '加入清单', exact: true });
    await button.scrollIntoViewIfNeeded();
    await expect(page.locator('.sticky-chrome')).toHaveClass(/is-compact/);
    await button.hover();
    let before = await page.evaluate(() => scrollY);
    expect(before).toBeGreaterThan(300);
    await page.evaluate(() => {
      (window as any).__mutationLoads = 0;
      new MutationObserver(() => {
        if (document.querySelector('.t-loading__fullscreen')) (window as any).__mutationLoads++;
      }).observe(document.body, { childList: true, subtree: true });
    });
    await button.evaluate((el) =>
      el.addEventListener(
        'pointerdown',
        () => {
          (window as any).__beforeMutationScroll = scrollY;
        },
        { once: true },
      ),
    );
    await button.click();
    before = await page.evaluate(() => (window as any).__beforeMutationScroll);
    expect(before).toBeGreaterThan(300);
    if (fails) {
      await expect(page.getByText('操作失败测试').first()).toBeVisible();
      await expect(button).toBeEnabled();
      await expect(card.getByText('已加入选品清单')).toHaveCount(0);
    } else {
      await expect(button).toBeDisabled();
      await expect(card.getByText('已加入选品清单')).toBeVisible();
      await expect(page.locator('.header-tools .t-badge')).toContainText('1');
    }
    expect(productReads).toEqual([1, 2]);
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(before, 0);
    expect(await page.evaluate(() => (window as any).__mutationLoads)).toBe(0);
    const actionBox = await button.boundingBox();
    await page.mouse.click(actionBox!.x + actionBox!.width / 2, actionBox!.y - 12);
    await expect(page.locator('.t-drawer--open')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(before, 0);
  });
}
test('basket removal centers loading without moving the icon link', async ({ page }) => {
  await fixture(page, { basket: true, failMutation: 'remove' });
  await page.goto('/store/selection-center?view=basket');
  const remove = page.locator('.basket-row').first().getByText('移除', { exact: true });
  await expect(remove.locator('.t-icon')).toBeVisible();
  const before = await checkLoadingOnClick(page, remove, '**/api/admin/store-product-center/selection/*');
  await expect(page.getByText('操作失败测试').first()).toBeVisible();
  await expect(remove.locator('.t-icon')).toHaveCSS('opacity', '1');
  expect(await remove.boundingBox()).toEqual(before);
});

for (const action of ['remove', 'join'] as const) {
  for (const fails of [false, true]) {
    test(`basket ${action} stays local and reports mutation failure=${fails}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 500 });
      await fixture(page, { basket: true, failMutation: fails ? action : undefined });
      let productReads = 0;
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/admin/store-product-center/products') productReads++;
      });
      await page.goto('/store/selection-center?view=basket');
      await expect(page.locator('.basket-row')).toHaveCount(6);
      const scroll = page.locator('.selection-scroll');
      await scroll.evaluate((el) => {
        el.scrollTop = 100;
      });
      const before = await scroll.evaluate((el) => el.scrollTop),
        reads = productReads;
      await page.evaluate(() => {
        (window as any).__mutationLoads = 0;
        new MutationObserver(() => {
          if (document.querySelector('.t-loading__fullscreen')) (window as any).__mutationLoads++;
        }).observe(document.body, { childList: true, subtree: true });
      });
      if (action === 'remove') await page.locator('.basket-row').nth(1).getByText('移除', { exact: true }).click();
      else await page.getByRole('button', { name: '加入门店', exact: true }).click();
      if (fails) {
        await expect(page.getByText('操作失败测试').first()).toBeVisible();
        await expect(page.locator('.summary-total')).toContainText('12');
        await expect(page.locator('.basket-row')).toHaveCount(6);
      } else if (action === 'remove') {
        await expect(page.locator('.summary-total')).toContainText('11');
        await expect(page.locator('.basket-row')).toHaveCount(5);
      } else {
        await expect(page.locator('.t-dialog:visible')).toContainText('成功 11 件，失败 1 件');
        await expect(page.locator('.summary-total')).toContainText('1');
      }
      expect(productReads).toBe(reads);
      expect(await page.evaluate(() => (window as any).__mutationLoads)).toBe(0);
      if (action === 'remove' || fails) expect(await scroll.evaluate((el) => el.scrollTop)).toBeCloseTo(before, 0);
    });
  }
}

for (const type of ['finished', 'accessory'] as const) {
  test(`second-level category arrows only indicate actual children for ${type}`, async ({ page }) => {
    await fixture(page);
    await page.route('**/api/admin/store-product-center/categories?**', (route) =>
      route.fulfill({
        json: ok([
          { id: 1, parentId: null, name: '根类目', type },
          { id: 2, parentId: 1, name: '有下级', type },
          { id: 3, parentId: 2, name: '三级', type },
          { id: 4, parentId: 3, name: '四级', type },
          { id: 5, parentId: 1, name: '无下级', type },
        ]),
      }),
    );
    await page.goto('/store/selection-center');
    await expect(page.locator('.product-card')).toHaveCount(20);
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    const panel = page.locator('.selection-category-panel');
    await panel.getByRole('tab', { name: type === 'finished' ? '成品现货' : '配件', exact: true }).hover();
    const withChildren = panel
      .locator('.deep-second-title')
      .filter({ has: page.getByRole('button', { name: '有下级', exact: true }) });
    const withoutChildren = panel
      .locator('.deep-second-title')
      .filter({ has: page.getByRole('button', { name: '无下级', exact: true }) });
    await expect(withChildren.locator('.level-connector')).toHaveCount(1);
    await expect(withoutChildren.locator('.level-connector')).toHaveCount(0);
    await withoutChildren.getByRole('button').click();
    await expect(page.getByRole('button', { name: '商品分类', exact: true })).toContainText('无下级');
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    await panel.getByRole('button', { name: '有下级', exact: true }).click();
    await expect(page.getByRole('button', { name: '商品分类', exact: true })).toContainText('有下级');
  });
}

for (const type of ['finished', 'accessory'] as const) {
  for (const deep of [false, true]) {
    test(`category branch and terminal styles follow confirmed hierarchy for ${type}, deep=${deep}`, async ({
      page,
    }) => {
      await fixture(page);
      await page.route('**/api/admin/store-product-center/categories?**', (route) =>
        route.fulfill({
          json: ok([
            { id: 1, parentId: null, name: '根类目', type },
            { id: 2, parentId: 1, name: '有下级类目', type },
            { id: 3, parentId: 2, name: '三级', type },
            ...(deep ? [{ id: 4, parentId: 3, name: '四级', type }] : []),
            { id: 5, parentId: 1, name: '无下级类目', type },
          ]),
        }),
      );
      await page.goto('/store/selection-center');
      await expect(page.locator('.product-card')).toHaveCount(20);
      await page.getByRole('button', { name: '商品分类', exact: true }).hover();
      const panel = page.locator('.selection-category-panel');
      await panel.getByRole('tab', { name: type === 'finished' ? '成品现货' : '配件', exact: true }).hover();
      const branch = panel.getByRole('button', { name: '有下级类目', exact: true });
      const leaf = panel.getByRole('button', { name: '无下级类目', exact: true });
      const style = (element: HTMLElement) => {
        const s = getComputedStyle(element);
        return { color: s.color, fontSize: s.fontSize, fontWeight: s.fontWeight, lineHeight: s.lineHeight };
      };
      expect((await branch.evaluate(style)).fontSize).toBe((await leaf.evaluate(style)).fontSize);
      await expect(branch).toHaveAttribute('data-category-level', '2');
      await expect(leaf).toHaveAttribute('data-category-level', '2');
      await expect(branch.locator('.level-connector')).toHaveCount(1);
      await expect(leaf.locator('.level-connector')).toHaveCount(0);
      const secondaryColor = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--td-text-color-secondary)';
        document.body.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      expect((await branch.evaluate(style)).color).toBe(secondaryColor);
      expect((await leaf.evaluate(style)).color).not.toBe(secondaryColor);
      const third = panel.getByRole('button', { name: '三级', exact: true });
      await expect(third).toHaveAttribute('data-category-level', '3');
      await expect(third.locator('.level-connector')).toHaveCount(0);
      if (deep) expect((await third.evaluate(style)).color).toBe(secondaryColor);
      else expect((await third.evaluate(style)).color).not.toBe(secondaryColor);
      const labelBox = await branch.locator('.category-label').boundingBox();
      const arrowBox = await branch.locator('.level-connector').boundingBox();
      expect(Math.abs(labelBox!.y + labelBox!.height / 2 - arrowBox!.y - arrowBox!.height / 2)).toBeLessThanOrEqual(1);
      // Choosing a category dismisses the popup. Reopen it only after the previous
      // overlay has left, so the next click targets the newly opened panel.
      const trigger = page.getByRole('button', { name: '商品分类', exact: true });
      const reopenAfterSelection = async (label: string) => {
        await expect(trigger).toContainText(label);
        await expect(panel).toBeHidden();
        await trigger.hover();
        await expect(panel).toBeVisible();
      };
      await third.click();
      await reopenAfterSelection('三级');
      await expect(third).toHaveAttribute('aria-pressed', 'true');
      expect((await third.evaluate(style)).color).not.toBe(secondaryColor);

      await leaf.click();
      await reopenAfterSelection('无下级类目');
      await expect(leaf).toHaveAttribute('aria-pressed', 'true');
      await expect(branch).toHaveAttribute('aria-pressed', 'false');
      expect((await leaf.evaluate(style)).color).not.toBe((await branch.evaluate(style)).color);
    });
  }
}

for (const width of [1440, 640]) {
  test(`long SKU values grow the column without wrapping at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page, { longSingleSpec: true });
    await page.goto('/store/selection-center');
    await page.locator('.product-card').first().click();
    const drawer = page.locator('.t-drawer--open'),
      table = drawer.locator('.selection-sales-table');
    await table.scrollIntoViewIfNeeded();
    await expect(table.locator('tbody tr')).toHaveCount(2);
    const cells = table.locator('tbody tr td').filter({ hasText: '超长完整商品规格内容' });
    await expect(cells).toHaveCount(2);
    for (const cell of await cells.all()) {
      await expect(cell).toHaveText('超长完整商品规格内容'.repeat(18));
      const box = await cell.evaluate((el) => ({
        whiteSpace: getComputedStyle(el).whiteSpace,
        width: el.clientWidth,
        full: el.scrollWidth,
      }));
      expect(box.whiteSpace).toBe('nowrap');
      expect(box.width).toBeGreaterThan(1120);
      expect(box.full).toBeLessThanOrEqual(box.width + 1);
    }
    await expect(table.locator('th').first()).toHaveText('商品规格');
    const scroller = table.locator('.t-table__content');
    await scroller.hover();
    await page.mouse.wheel(10000, 0);
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    await expect(table.locator('th').last()).toBeInViewport();
    expect(
      await drawer.locator('.t-drawer__body').evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await page.mouse.wheel(-10000, 0);
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBe(0);
    await expect(table.locator('th').first()).toBeInViewport();
  });
}

for (const productIndex of [0, 1]) {
  for (const singleSpecs of [false, true]) {
    test(`price follows specifications without changing values, product=${productIndex}, single=${singleSpecs}`, async ({
      page,
    }) => {
      await fixture(page, { singleSpecs });
      await page.goto('/store/selection-center');
      await page.locator('.product-card').nth(productIndex).click();
      const table = page.locator('.selection-sales-table');
      await expect(table.getByRole('columnheader', { name: '价格', exact: true })).toBeVisible();
      const headings = await table.locator('th').allTextContents();
      const priceIndex = singleSpecs ? 1 : 2;
      expect(headings[priceIndex].trim()).toBe('价格');
      expect(headings[priceIndex - 1].trim()).toBe(singleSpecs ? '商品规格' : '尺寸');
      expect(headings).not.toContain('门店适用价格');
      await expect(table.locator('tbody tr').nth(0).locator('td').nth(priceIndex)).toHaveText('¥ 10');
      await expect(table.locator('tbody tr').nth(1).locator('td').nth(priceIndex)).toHaveText('¥ 20');
    });
  }
}

test('basket shows only current supply-chain labels below names and retains unavailable product information', async ({ page }) => {
  const states = [
    { state: 'warehouse', text: '该商品已被供应链放入仓库', theme: 'warning', variant: 'light' },
    { state: 'recycle', text: '该商品已被供应链放入回收站', theme: 'warning', variant: 'dark' },
    { state: 'purged', text: '该商品已被供应链彻底删除', theme: 'danger', variant: 'dark' },
  ] as const;
  let relisted = false;
  await fixture(page, {
    basket: true,
    basketRow: (row, i) => {
      const state = !relisted && states[i]?.state;
      return {
        name: `${row.type}-${i}`,
        operationsUnavailableState: state || null,
        imageUrl: i === 0 || relisted ? productImage : i === 1 ? '/basket-broken-image.png' : null,
        priceMin: i === 0 || relisted ? 2200 : null,
        priceMax: i === 0 || relisted ? 2200 : null,
        reasons: !relisted && i === 1 ? ['请先完善当前门店级别的商品价格配置'] : [],
        canAdd: !state && row.canAdd,
      };
    },
  });
  await page.route('**/basket-broken-image.png', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/store/selection-center?view=basket');
  for (const [type, tab] of [['finished', '成品现货'], ['accessory', '配件']]) {
    await page.locator('.selection-tabs').getByText(`${tab}（6）`, { exact: true }).click();
    const rows = page.locator('.basket-row');
    for (const [i, { text, theme, variant }] of states.entries()) {
      const row = rows.nth(i);
      await expect(row.locator('.product-name')).toHaveText(`${type}-${i}`);
      const label = row.locator('.product-name + .t-space .t-tag');
      await expect(label).toHaveText(text);
      await expect(label).toHaveClass(new RegExp(`t-tag--${theme}\\b`));
      await expect(label).toHaveClass(new RegExp(`t-tag--${variant}\\b`));
      const gap = await row.locator('.basket-product-info').evaluate((info) => {
        const title = info.querySelector('.product-name')!.getBoundingClientRect();
        const labels = info.querySelector('.t-space')!.getBoundingClientRect();
        return labels.top - title.bottom;
      });
      expect(gap).toBeCloseTo(4, 1);
      await expect(row.getByText('移除', { exact: true })).toBeVisible();
    }
    await expect(rows.first().locator('.basket-thumbnail img')).toHaveJSProperty('naturalWidth', 1);
    await expect(rows.first().locator('.basket-price')).toHaveText('¥ 2,200');
    await expect(rows.first().locator('.secondary')).toHaveCount(0);
    for (const i of [1, 2]) {
      await expect(rows.nth(i).getByRole('img', { name: '暂无商品图片' })).toBeVisible();
      await expect(rows.nth(i).locator('.basket-price')).toHaveText('—');
    }
    await expect(rows.nth(1).getByText('请先完善当前门店级别的商品价格配置')).toBeVisible();
    await expect(rows.nth(3).getByText(/该商品已被/)).toHaveCount(0);
  }
  relisted = true;
  await page.locator('.selection-tabs').getByText('成品现货（6）', { exact: true }).click();
  const restored = page.locator('.basket-row').nth(1);
  await expect(restored.locator('.product-name')).toHaveText('finished-1');
  await expect(restored.getByText(/该商品已被/)).toHaveCount(0);
  await expect(restored.locator('.basket-thumbnail img')).toHaveJSProperty('naturalWidth', 1);
  await expect(restored.locator('.basket-price')).toHaveText('¥ 2,200');
});

test('basket opens retained product details and uses a warning toast when the details are gone', async ({ page }) => {
  const states = ['warehouse', 'recycle', 'purged'] as const;
  await fixture(page, {
    basket: true,
    media: 'image',
    basketRow: (row, i) => ({
      name: i === 3 ? '商品当前不可用' : `${row.type}-${i}`,
      operationsUnavailableState: states[i] ?? null,
      canAdd: i > 3 && row.canAdd,
    }),
    basketDetailMissing: (product) => product.name === '商品当前不可用',
  });
  await page.goto('/store/selection-center?view=basket');
  const drawer = page.locator('.t-drawer--open');
  for (const [type, tab] of [['finished', '成品现货'], ['accessory', '配件']]) {
    await page.locator('.selection-tabs').getByText(`${tab}（6）`, { exact: true }).click();
    const rows = page.locator('.basket-row');
    await expect(rows.first().locator('.product-name')).toHaveText(`${type}-0`);
    for (let i = 0; i < states.length; i++) {
      await rows.nth(i).click();
      await expect(drawer.locator('.product-name')).toHaveText(`${type}-${i}`);
      await expect(drawer.locator('.media-stage img')).toHaveJSProperty('naturalWidth', 1);
      await expect(drawer.getByRole('button', { name: '加入清单', exact: true })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(drawer).toHaveCount(0);
    }
    await rows.nth(3).press('Enter');
    await expect(page.locator('.t-message.t-is-warning').getByText('该商品已删除，无法查看详情', { exact: true }).last()).toBeVisible();
    await expect(drawer).toHaveCount(0);
    await expect(page.locator('.selection-center .t-alert')).toHaveCount(0);
    await expect(rows.nth(3).getByText('移除', { exact: true })).toBeVisible();
  }
});

test('a late basket detail response is discarded after switching basket tabs', async ({ page }) => {
  let release!: () => void;
  const heldResponse = new Promise<void>((resolve) => { release = resolve; });
  await fixture(page, { basket: true, beforeDetailResponse: () => heldResponse });
  await page.goto('/store/selection-center?view=basket');
  const request = page.waitForRequest('**/store-product-center/selection/100/detail?**');
  const response = page.waitForResponse('**/store-product-center/selection/100/detail?**');
  try {
    await page.locator('.basket-row').first().click();
    await request;
    await page.locator('.selection-tabs').getByText('配件（6）', { exact: true }).click();
    await expect(page.locator('.basket-row').first().locator('.product-name')).toHaveText('金属桌脚');
  } finally {
    release();
  }
  await response;
  await expect(page.locator('.t-drawer--open')).toHaveCount(0);
  await expect(page.locator('.basket-row').first().locator('.product-name')).toHaveText('金属桌脚');
});

test('basket price heading is concise for both product types without changing values', async ({ page }) => {
  await fixture(page, { basket: true });
  await page.goto('/store/selection-center?view=basket');
  for (const type of ['成品现货', '配件']) {
    await page.locator('.selection-tabs').getByText(`${type}（6）`, { exact: true }).click();
    await expect(page.locator('.basket-row')).toHaveCount(6);
    await expect(page.locator('.basket-columns')).toHaveText('商品信息价格操作');
    await expect(page.locator('.basket-price').first()).toHaveText('¥ 10 – 20');
    await expect(page.locator('.basket-price')).toHaveCount(6);
  }
});

for (const type of ['finished', 'accessory'] as const) {
  test(`real mixed category depths preserve fourth-level color and connectors: ${type}`, async ({ page }) => {
    await fixture(page);
    await page.route('**/api/admin/store-product-center/categories?**', (route) =>
      route.fulfill({
        json: ok([
          { id: 140, parentId: null, name: '电视柜', type },
          { id: 141, parentId: 140, name: '落地式电视柜', type },
          { id: 142, parentId: 140, name: '壁挂式电视柜', type },
          { id: 63, parentId: null, name: '茶几', type },
          { id: 78, parentId: 63, name: '组合茶几', type },
          { id: 79, parentId: 78, name: '圆形组合茶几', type },
          { id: 133, parentId: null, name: '浴室柜', type },
          { id: 134, parentId: 133, name: '壁挂式浴室柜', type },
          { id: 135, parentId: 134, name: '单盆壁挂式浴室柜', type },
          { id: 136, parentId: 135, name: '台上盆单盆壁挂式浴室柜', type },
          { id: 137, parentId: 135, name: '台下盆单盆壁挂式浴室柜', type },
          { id: 151, parentId: 136, name: '四级父项的下级', type },
        ]),
      }),
    );
    await page.goto('/store/selection-center');
    await expect(page.locator('.product-card')).toHaveCount(20);
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    const panel = page.locator('.selection-category-panel');
    await panel.getByRole('tab', { name: type === 'finished' ? '成品现货' : '配件', exact: true }).hover();
    const button = (name: string) => panel.getByRole('button', { name, exact: true });
    const colors = await page.evaluate(() => {
      const el = document.createElement('span');
      document.body.append(el);
      const get = (token: string) => {
        el.style.color = `var(${token})`;
        return getComputedStyle(el).color;
      };
      const result = { primary: get('--td-text-color-primary'), secondary: get('--td-text-color-secondary') };
      el.remove();
      return result;
    });
    for (const name of ['台上盆单盆壁挂式浴室柜', '台下盆单盆壁挂式浴室柜']) {
      await expect(button(name)).toHaveAttribute('data-category-level', '4');
      await expect(button(name)).toHaveCSS('color', colors.primary);
      await expect(button(name).locator('.level-connector')).toHaveCount(0);
    }
    await page.screenshot({
      path: test.info().outputPath('mixed-category.png'),
      fullPage: true,
      animations: 'disabled',
    });
    for (const name of ['组合茶几', '壁挂式浴室柜', '单盆壁挂式浴室柜'])
      await expect(button(name)).toHaveCSS('color', colors.secondary);
    for (const name of ['落地式电视柜', '壁挂式电视柜', '圆形组合茶几'])
      await expect(button(name)).toHaveCSS('color', colors.primary);
    for (const name of ['电视柜', '组合茶几', '壁挂式浴室柜'])
      await expect(button(name).locator('.level-connector')).toHaveCount(1);
    for (const name of ['落地式电视柜', '壁挂式电视柜', '圆形组合茶几', '单盆壁挂式浴室柜'])
      await expect(button(name).locator('.level-connector')).toHaveCount(0);
    await button('台上盆单盆壁挂式浴室柜').click();
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    await expect(button('台上盆单盆壁挂式浴室柜')).toHaveAttribute('aria-pressed', 'true');
    await expect(button('台上盆单盆壁挂式浴室柜')).not.toHaveCSS('color', colors.primary);
  });
}

test('quick filters use secondary typography and preserve selected feedback', async ({ page }) => {
  await fixture(page);
  await page.goto('/store/selection-center');
  const filters = page.locator('.quick-filter-row');
  for (const name of ['成品现货', '配件', '未加入门店', '已加入门店']) {
    const button = filters.getByRole('button', { name, exact: true });
    await expect(button).toHaveCSS('font-size', '12px');
    await expect(button).toHaveCSS('line-height', '20px');
    const before = await button.getAttribute('aria-pressed');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
  }
  const target = filters.getByRole('button', { name: '成品现货', exact: true });
  if ((await target.getAttribute('aria-pressed')) !== 'true') await target.click();
  const selectedColor = await target.evaluate((el) => getComputedStyle(el).color);
  await target.click();
  await expect(target).toHaveAttribute('aria-pressed', 'false');
  await expect
    .poll(() => target.locator('.filter-secondary-label').evaluate((el) => getComputedStyle(el).color))
    .not.toBe(selectedColor);
});

for (const media of ['image', 'video'] as const) {
  test(`description ${media} preview hides visible caption but retains accessible action`, async ({ page }) => {
    await fixture(page, { descriptionMedia: media });
    await page.goto('/store/selection-center');
    await page.locator('.product-card').first().click();
    const button = page
      .locator('.selection-description')
      .getByRole('button', { name: media === 'image' ? '详情图片 点击查看大图' : '点击播放视频' });
    await expect(button).toHaveCount(1);
    const label = button.locator('span');
    await expect(label).toHaveCSS('clip-path', 'inset(50%)');
    await expect(label).toHaveCSS('position', 'absolute');
    await button.click();
    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toContainText('商品媒体');
    await expect(dialog.locator(media === 'image' ? 'img' : 'video')).toHaveAttribute(
      'src',
      media === 'image' ? '/description.png' : '/description.webm',
    );
  });
}

for (const width of [1440, 640]) {
  test(`detail thumbnails and video marker center inside selected surfaces at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fixture(page, { media: 'both', thumbnailRatios: true });
    await page.goto('/store/selection-center');
    await page.locator('.product-card').first().click();
    const drawer = page.locator('.t-drawer--open');
    await expect(drawer.locator('.media-thumb')).toHaveCount(3);
    const playIcon = drawer.getByLabel('播放商品视频', { exact: true }).locator('.thumbnail-play-icon');
    await expect(playIcon).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect.poll(async () => (await drawer.boundingBox())!.x).toBeGreaterThanOrEqual(0);
    for (const surface of await drawer.locator('.media-thumbnails > .t-tag').all()) {
      const delta = await surface.evaluate((el) => {
        const box = el.getBoundingClientRect(),
          thumb = el.querySelector('.media-thumb')!.getBoundingClientRect();
        return [
          Math.abs(box.x + box.width / 2 - thumb.x - thumb.width / 2),
          Math.abs(box.y + box.height / 2 - thumb.y - thumb.height / 2),
        ];
      });
      expect(delta[0]).toBeLessThanOrEqual(1);
      expect(delta[1]).toBeLessThanOrEqual(1);
    }
    const offsets = await drawer
      .locator('.media-thumb')
      .first()
      .evaluate((el) => {
        const thumb = el.getBoundingClientRect(),
          icon = el.querySelector('.thumbnail-play-icon')!.getBoundingClientRect();
        return [
          Math.abs(icon.x + icon.width / 2 - thumb.x - thumb.width / 2),
          Math.abs(icon.y + icon.height / 2 - thumb.y - thumb.height / 2),
        ];
      });
    expect(offsets[0]).toBeLessThanOrEqual(1);
    expect(offsets[1]).toBeLessThanOrEqual(1);
    await expect(drawer.locator('.media-thumb img').nth(0)).toHaveCSS('object-position', '50% 50%');
    const stage = drawer.locator('.media-stage');
    await expect(stage).toHaveCSS('background-color', 'rgb(243, 243, 243)');
    for (const imageNumber of [1, 2]) {
      await drawer.getByLabel(`查看商品图片${imageNumber}`, { exact: true }).click();
      const image = stage.locator('img');
      await expect(image).toHaveCSS('object-fit', 'contain');
      await expect(image).toHaveCSS('object-position', '50% 50%');
    }
    await expect(playIcon).toHaveCSS('color', 'rgb(255, 255, 255)');
    await drawer.getByLabel('播放商品视频', { exact: true }).click();
    await expect(drawer.locator('.media-stage > video')).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath('thumbnail-alignment.png'), animations: 'disabled' });
  });
}

for (const type of ['finished', 'accessory'] as const) {
  test(`actual preview categories render correct levels colors and arrows: ${type}`, async ({ page }) => {
    const fs = await import('node:fs');
    // Read-only preview category snapshot captured 2026-11-13; no account or session data.
    const rows: CenterCategory[] = JSON.parse(fs.readFileSync('tests/fixtures/selection-category-tree.json', 'utf8'));
    await fixture(page);
    await page.route('**/api/admin/store-product-center/categories?**', (route) => route.fulfill({ json: ok(rows) }));
    await page.goto('/store/selection-center');
    await expect(page.locator('.product-card')).toHaveCount(20);
    await page.getByRole('button', { name: '商品分类', exact: true }).hover();
    const panel = page.locator('.selection-category-panel');
    await panel.getByRole('tab', { name: type === 'finished' ? '成品现货' : '配件', exact: true }).hover();
    const items = rows.filter((r) => r.type === type),
      byId = new Map(items.map((r) => [r.id, r]));
    const depth = (r: any): number => (r.parentId ? 1 + depth(byId.get(r.parentId)) : 1);
    const colors = await page.evaluate(() => {
      const p = document.createElement('span');
      document.body.append(p);
      p.style.color = 'var(--td-text-color-primary)';
      const primary = getComputedStyle(p).color;
      p.style.color = 'var(--td-text-color-secondary)';
      const secondary = getComputedStyle(p).color;
      p.remove();
      return { primary, secondary };
    });
    const observed = [];
    await expect(panel.locator('[data-category-level]')).toHaveCount(items.length);
    for (const r of items) {
      const level = depth(r),
        children = items.filter((x) => x.parentId === r.id);
      const b = panel.getByRole('button', { name: r.name, exact: true });
      await expect(b).toHaveAttribute('data-category-level', String(level));
      await expect(b).toHaveCSS(
        'color',
        (level === 2 || level === 3) && children.length > 0 ? colors.secondary : colors.primary,
      );
      await expect(b).toHaveCSS('font-weight', level === 1 ? '600' : '400');
      const arrows =
        children.length &&
        (level === 2 || (level === 1 && children.every((c) => !items.some((x) => x.parentId === c.id))))
          ? 1
          : 0;
      await expect(b.locator('.level-connector')).toHaveCount(arrows);
      observed.push({
        name: r.name,
        id: r.id,
        parent: r.parentId,
        level,
        color: await b.evaluate((el) => getComputedStyle(el).color),
        arrows,
      });
    }
    fs.writeFileSync(
      test.info().outputPath('actual-category-computed.json'),
      JSON.stringify(
        { type, source: 'read-only preview database; isolated browser, not user authenticated page', observed },
        null,
        2,
      ),
    );
    await page.screenshot({ path: test.info().outputPath('actual-category-top.png'), animations: 'disabled' });
    await panel.locator('.catalog-hover-content').evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.screenshot({ path: test.info().outputPath('actual-category-bottom.png'), animations: 'disabled' });
  });
}

test('personal pagination uses 51 finished items while the badge and summary include both accessories', async ({ page }) => {
  await fixture(page, { basket: 'large', media: 'both' });
  await page.setViewportSize({ width: 1440, height: 850 });
  await page.goto('/store/selection-center?view=basket');
  const rows = page.locator('.basket-row'), pager = page.locator('.zdm-admin-pagination');
  await expect(rows).toHaveCount(10);
  const thumbnail = rows.first().locator('.basket-thumbnail img');
  await expect(thumbnail).toHaveCSS('width', '64px');
  await expect(thumbnail).toHaveCSS('height', '64px');
  await expect(thumbnail).toHaveCSS('object-fit', 'cover');
  for (const [selector, size] of [['.product-name', '16px'], ['.basket-price', '18px']] as const) {
    await expect(rows.first().locator(selector)).toHaveCSS('font-weight', '600');
    await expect(rows.first().locator(selector)).toHaveCSS('font-size', size);
  }
  const meter = page.locator('.summary-meter > i');
  await expect(meter).toHaveCount(2);
  await expect(meter.first()).toHaveCSS('flex-grow', '51');
  await expect(meter.last()).toHaveCSS('flex-grow', '2');
  await expect(pager.locator('.t-pagination__select input')).toHaveValue('10 条/页');
  await expect(pager.locator('.t-pagination__total')).toContainText('51');
  await expect(page.locator('.summary-total')).toContainText('53');
  await expect(page.locator('.header-tools .t-badge')).toContainText('53');
  await expect(pager).toHaveCSS('padding', '16px');
  const rightInset = await pager.evaluate((container) =>
    container.getBoundingClientRect().right - container.querySelector('.t-pagination')!.getBoundingClientRect().right);
  expect(rightInset).toBeCloseTo(16, 0);
  await expect(pager.locator('..')).toHaveCSS('padding', '0px');
  await pager.locator('.t-pagination__pager').getByText('6', { exact: true }).click();
  await expect(rows).toHaveCount(1);
  const setSize = async (size: number) => {
    await pager.locator('.t-pagination__select').click();
    const option = page.locator('.t-select-option:visible').getByText(size + ' 条/页', { exact: true });
    await option.click();
    await expect(pager.locator('.t-pagination__select input')).toHaveValue(size + ' 条/页');
  };
  await setSize(20);
  await expect(rows).toHaveCount(20);
  await pager.locator('.t-pagination__pager').getByText('3', { exact: true }).click();
  await expect(rows).toHaveCount(11);
  await page.getByText('配件（2）', { exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(pager.locator('.t-pagination__total')).toContainText('2');
  await page.getByText('成品现货（51）', { exact: true }).click();
  await expect(rows).toHaveCount(20);
  await setSize(50);
  await expect(rows).toHaveCount(50);
  const list = page.locator('.selection-panel');
  const side = page.locator('.basket-summary');
  const desktop = (await list.boundingBox())!;
  expect(desktop.x + desktop.width).toBeLessThanOrEqual((await side.boundingBox())!.x);
  await page.setViewportSize({ width: 1120, height: 850 });
  const stacked = (await list.boundingBox())!;
  expect(stacked.y + stacked.height).toBeLessThanOrEqual((await side.boundingBox())!.y);
  await page.setViewportSize({ width: 740, height: 850 });
  await expect(pager.locator('.t-pagination')).toHaveCSS('display', 'grid');
  const inside = await pager.evaluate((el) => {
    const bounds = el.getBoundingClientRect();
    return [...el.querySelectorAll('.t-pagination__btn, .t-pagination__select')].every((child) => {
      const rect = child.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right;
    });
  });
  expect(inside).toBe(true);
  await pager.locator('.t-pagination__btn-next').click();
  await expect(rows).toHaveCount(1);
  await rows.getByText('移除', { exact: true }).click();
  await expect(rows).toHaveCount(50);
  await expect(pager.locator('.t-pagination__total')).toContainText('50');
  await expect(page.locator('.summary-total')).toContainText('52');
  await expect(meter.first()).toHaveCSS('flex-grow', '50');
  await expect(meter.last()).toHaveCSS('flex-grow', '2');
});

test('catalog appends 20, 40 and 41 items, coalesces bottom events and retries the failed batch', async ({ page }) => {
  await fixture(page, { catalogCount: 42 }); // One already belongs to the store.
  await page.setViewportSize({ width: 1240, height: 650 });
  const reads: number[] = [];
  let release!: () => void;
  const firstAttempt = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/admin/store-product-center/products?**', async (route) => {
    const number = Number(new URL(route.request().url()).searchParams.get('page'));
    reads.push(number);
    expect(new URL(route.request().url()).searchParams.get('pageSize')).toBe('20');
    if (number === 2 && reads.filter((page) => page === 2).length === 1) {
      await firstAttempt;
      return route.fulfill({ status: 503, json: { code: 503, message: '本批商品加载失败' } });
    }
    return route.fallback();
  });
  await page.goto('/store/selection-center');
  const cards = page.locator('.product-card');
  await expect(cards).toHaveCount(20);
  await expect(page.locator('.t-pagination')).toHaveCount(0);
  const bottom = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await bottom();
  await expect.poll(() => reads).toEqual([1, 2]);
  await bottom();
  await bottom();
  release();
  await expect(page.getByRole('alert')).toContainText('本批商品加载失败');
  await expect(cards).toHaveCount(20);
  await page.getByRole('alert').getByRole('button', { name: '重试' }).click();
  await expect(cards).toHaveCount(40);
  await bottom();
  await expect(cards).toHaveCount(41);
  await bottom();
  await cards.nth(32).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await cards.nth(32).click();
  await expect(page.locator('.t-drawer--open')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.t-drawer--open')).toHaveCount(0);
  await expect(cards).toHaveCount(41);
  expect(await page.evaluate(() => scrollY)).toBe(before);
  expect(reads).toEqual([1, 2, 2, 3]);
});

for (const change of ['search', 'type', 'store'] as const) {
  test(`a late catalog batch cannot overwrite a new ${change}`, async ({ page }) => {
    await fixture(page, { catalogCount: 42 });
    await page.setViewportSize({ width: 1240, height: 650 });
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/admin/store-product-center/products?**', async (route) => {
      const params = new URL(route.request().url()).searchParams;
      if (params.get('context') === '1:99:7') {
        return route.fulfill({ json: ok({ records: [], total: 0, page: 1, pageSize: 20 }) });
      }
      if (params.get('page') === '2') await delayed;
      return route.fallback();
    });
    await page.goto('/store/selection-center');
    const cards = page.locator('.product-card');
    await expect(cards).toHaveCount(20);
    const old = page.waitForRequest((req) => req.url().includes('/products?') && new URL(req.url()).searchParams.get('page') === '2');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const oldRequest = await old;
    if (change === 'store') {
      await page.route('**/api/admin/store-product-center/context', (route) => route.fulfill({
        json: ok({ key: '1:99:7', storeName: '门店乙', maintain: { finished: true, accessory: true } }),
      }));
      await page.evaluate(() => {
        const user = JSON.parse(localStorage.getItem('zdm-admin-user')!);
        localStorage.setItem('zdm-admin-user', JSON.stringify({ ...user, storeId: 99 }));
        window.dispatchEvent(new StorageEvent('storage', { key: 'zdm-admin-user' }));
      });
      await expect(page.getByText('门店乙', { exact: true })).toBeVisible();
      await expect(page.getByText('暂无符合条件的商品')).toBeVisible();
    } else if (change === 'search') {
      await page.getByPlaceholder('请输入商品名称').fill('岩板');
      await page.getByPlaceholder('请输入商品名称').press('Enter');
    } else {
      await page.getByRole('button', { name: '配件', exact: true }).click();
    }
    release();
    await (await oldRequest.response())?.finished();
    await expect(cards).toHaveCount(change === 'store' ? 0 : 20);
    await expect(page.locator('.product-card').filter({ hasText: '金属桌脚' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  });
}

test('a detail read started before the first add keeps the confirmed selection', async ({ page }) => {
  let entered!: () => void;
  let release!: () => void;
  const requested = new Promise<void>((resolve) => { entered = resolve; });
  const held = new Promise<void>((resolve) => { release = resolve; });
  const writes = await fixture(page, {
    beforeDetailResponse: async () => { entered(); await held; },
  });
  await page.goto('/store/selection-center?view=browse');
  const card = page.locator('.product-card').first();
  const add = card.getByRole('button', { name: '加入清单', exact: true });
  await card.click();
  await requested;
  try {
    await expect(card.getByRole('status', { name: '正在读取商品详情' })).toBeVisible();
    await expect(page.locator('.t-drawer--open')).toHaveCount(0);
    await add.click();
    await expect(page.locator('.header-tools .t-badge')).toContainText('1');
    await expect(add).toBeDisabled();
  } finally {
    release();
  }

  const drawer = page.locator('.t-drawer--open');
  await expect(drawer.getByText('已加入选品清单', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: '加入清单', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card.getByText('已加入选品清单', { exact: true })).toBeVisible();
  await expect(add).toBeDisabled();
  expect(writes.filter((request) => request.path === '/selection')).toHaveLength(1);
});

for (const entry of ['card', 'detail'] as const) {
  test(`a concurrent colleague selection updates the ${entry} without crediting the current employee`, async ({ page }) => {
    const id = entry === 'card' ? 1 : 2;
    const writes = await fixture(page, { racingColleague: { productId: id, name: '林梅' } });
    await page.goto('/store/selection-center');
    const card = page.locator('.product-card').nth(id - 1), drawer = page.locator('.t-drawer--open');
    if (entry === 'detail') await card.click();
    await (entry === 'detail' ? drawer : card).getByRole('button', { name: '加入清单', exact: true }).click();
    if (entry === 'card') await card.click();
    await expect(drawer.getByText('已加入选品清单·林梅', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: '加入清单', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(card.getByText('已加入选品清单·林梅', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: '加入清单', exact: true })).toBeDisabled();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: '选品清单' }).click();
    await expect(page.getByText('选品清单还是空的')).toBeVisible();
    expect(writes.filter((r) => r.path === '/selection')).toHaveLength(1);
  });
}
