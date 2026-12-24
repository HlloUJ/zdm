import { fileURLToPath } from 'node:url';
import { productWarehouseUrl } from './product-test-navigation';
import { expectMediaToFit, expectStandardImagePreviewAndDismiss } from './image-preview-assertions';
import { checkDecimalEditing } from './decimal-editing';
import { expect, test } from '@playwright/test';
import { installAdminApiMocks } from './admin-api-mocks';

test.beforeEach(async ({ page }) => {
  await installAdminApiMocks(page);
  await page.addInitScript(() => {
    localStorage.setItem('zdm-admin-token', 'dev-token');
    localStorage.setItem(
      'zdm-admin-user',
      JSON.stringify({
        id: 1,
        clientCode: 'supply-chain',
        name: '大板发布测试',
        roles: ['SUPER_ADMIN'],
        permissions: ['all'],
        dataPermission: 'all',
      }),
    );
  });
  await page.goto(productWarehouseUrl('/supply-chain/slab-management'));
});

test('发布直接进入三段整页表单，导航固定且返回保留列表状态', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.locator('.status-tabs .t-tabs__nav-item').filter({ hasText: '已上架' }).click();
  await page.getByRole('button', { name: '发布商品', exact: true }).click();
  const form = page.locator('.slab-publish-page');
  await expect(form).toBeVisible();
  await expect(form.getByRole('region', { name: '发布商品信息', exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', { name: '返回列表', exact: true })).toHaveCount(0);
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await expect(form.getByRole('heading', { level: 2 })).toHaveText(['图文描述', '基础信息', '销售信息']);
  for (const title of await form.locator('.form-section-title').all()) {
    await expect(title).toHaveCSS('font-size', '18px');
    await expect(title).toHaveCSS('line-height', '26px');
    await expect(title).toHaveCSS('font-weight', '400');
    await expect(title).toHaveCSS('margin-top', '24px');
    await expect(title).toHaveCSS('margin-bottom', '20px');
  }
  await expect(form.locator('.t-breadcrumb')).toHaveCount(0);
  const grid = form.locator('.publish-base-grid');
  await expect(grid).toHaveCSS('row-gap', '24px');
  await expect(grid).toHaveCSS('column-gap', '32px');
  for (const item of await grid.locator(':scope > .t-form__item').all())
    await expect(item).toHaveCSS('margin-bottom', '0px');
  const card = form.locator('.t-upload__card-container').first();
  const frame = await card.evaluate((element) => {
    const style = getComputedStyle(element);
    return { width: style.width, height: style.height, radius: style.borderRadius, border: style.borderTopStyle };
  });
  expect(frame).toEqual({ width: '110px', height: '110px', radius: '3px', border: 'dashed' });
  const sales = form.locator('#slab-product-sales');
  await expect(sales.locator('.t-form__label')).toHaveText([/成本价/, /供应商/, /荒料编号/, /大板编号/, /上架/]);
  await expect(sales.locator('.t-form-item__cost').getByRole('textbox')).toHaveCount(1);
  await checkDecimalEditing(sales.locator('.t-form-item__cost input'));
  await expect(sales.locator('.price-editor')).toHaveCount(0);
  await expect(form.getByRole('navigation').getByRole('link')).toHaveText(['图文描述', '基础信息', '销售信息']);
  await expect(form.getByText('当前分类', { exact: false })).toHaveCount(0);
  await expect(form.getByText('选择商品分类', { exact: true })).toHaveCount(0);
  await expect(form.locator('input[type="file"]')).toHaveCount(4);
  await form.getByRole('link', { name: '销售信息', exact: true }).click();
  await expect(form.getByRole('link', { name: '销售信息', exact: true })).toHaveAttribute('aria-current', 'location');
  await expect(form.getByRole('radio', { name: '暂不上架', exact: true })).toBeChecked();
  await expect(form.getByRole('button', { name: /^确认(?:新增|保存)$/, exact: true })).toBeInViewport();
  await expect(form.getByRole('navigation')).toBeInViewport();
  expect(await form.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(errors).toEqual([]);
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator('.status-tabs .t-tabs__nav-item').filter({ hasText: '已上架' })).toHaveClass(/t-is-active/);
});

test('缺少必填媒体时回到图文描述并保留已填内容', async ({ page }) => {
  await page.getByRole('button', { name: '发布商品', exact: true }).click();
  const form = page.locator('.slab-publish-page');
  await form.getByRole('link', { name: '销售信息', exact: true }).click();
  await form.locator('.t-form-item__sku').getByRole('textbox').fill('KEEP-SLAB-01');
  const cost = form.locator('.t-form-item__cost');
  const originalCostHeight = await cost.evaluate((element) => element.getBoundingClientRect().height);
  const originalSupplierOffset = await form
    .locator('.t-form-item__supplier')
    .evaluate((element) => element.getBoundingClientRect().top - element.closest('form')!.getBoundingClientRect().top);
  await form.getByRole('button', { name: /^确认(?:新增|保存)$/, exact: true }).click();
  await expect(cost.getByText('请输入成本价', { exact: true })).toHaveCount(1);
  expect(await cost.evaluate((element) => element.getBoundingClientRect().height)).toBe(originalCostHeight);
  expect(
    await form
      .locator('.t-form-item__supplier')
      .evaluate(
        (element) => element.getBoundingClientRect().top - element.closest('form')!.getBoundingClientRect().top,
      ),
  ).toBe(originalSupplierOffset);
  await expect(page.locator('.zdm-admin-feedback')).toHaveText('表单校验未通过，请检查标红字段');
  await expect(form.getByRole('link', { name: '图文描述', exact: true })).toHaveAttribute('aria-current', 'location');
  await expect(form.locator('.admin-media-upload--invalid').first()).toBeInViewport();
  await expect(form.locator('.t-form-item__sku').getByRole('textbox')).toHaveValue('KEEP-SLAB-01');
  for (const [field, message] of [
    ['variety', '请选择品种'],
    ['origin', '请选择产地'],
    ['textureId', '请选择纹理'],
    ['colorId', '请选择色系'],
    ['gradeId', '请选择等级'],
    ['length', '请输入长度'],
    ['width', '请输入宽度'],
    ['height', '请输入高度'],
    ['supplier', '请选择供应商'],
    ['blockNo', '请输入荒料编号'],
  ]) {
    const item = form.locator(`.t-form-item__${field}`);
    await expect(item.locator('.t-form__controls')).toHaveClass(/t-is-error/);
    await expect(item.getByText(message, { exact: true })).toHaveCount(1);
  }
  await expect(form.getByRole('radio', { name: '暂不上架', exact: true })).toBeChecked();
});

test('供应链编辑复用发布页三段表单并回填数据', async ({ page }) => {
  await page
    .getByRole('row', { name: /雪花白大板 06/ })
    .getByText('编辑', { exact: true })
    .click();
  const dialog = page.locator('.slab-publish-page');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.page-header, .t-breadcrumb')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '确认保存', exact: true })).toBeVisible();
  await expect(dialog.getByRole('region', { name: '发布商品信息', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '返回列表', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: '取消', exact: true })).toBeVisible();
  await expect(page.getByText('本次入库信息', { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(['图文描述', '基础信息', '销售信息']);
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await dialog.getByRole('link', { name: '销售信息', exact: true }).click();
  await expect(dialog.locator('.t-form-item__cost input')).toHaveValue('6800.00');
  await expect(dialog.locator('.t-form-item__stock')).toHaveCount(0);
  await expect(dialog.locator('#slab-product-sales')).not.toContainText('库存');
  await expect(dialog.locator('.t-form-item__blockNo').getByRole('textbox')).toBeEditable();
  await expect(dialog.locator('.t-form-item__blockNo').getByRole('textbox')).toHaveValue('HL-26038');
  await expect(dialog.getByRole('radio', { name: '立刻上架', exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('radio', { name: '暂不上架', exact: true })).toHaveCount(0);
  await expect(dialog.locator('.t-form-item__cost').getByRole('textbox')).toHaveCount(1);
  await expect(dialog.getByText('价格系数', { exact: true })).toHaveCount(0);
});

test('已上传视频点击空白区域打开播放器，删除后才允许重新上传', async ({ page }) => {
  await page.route('**/test-slab.png', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="2400"><rect width="900" height="2400" fill="navy"/></svg>',
  }));
  await page.route('**/test-slab.mp4', (route) => route.fulfill({
    contentType: 'video/webm',
    path: fileURLToPath(new URL('./fixtures/portrait-preview.webm', import.meta.url)),
  }));
  const videoSlab = {
    id: 6,
    name: '视频大板',
    status: 'warehouse',
    sourceStatus: 'warehouse',
    mainImageUrl: '/test-slab.png',
    mainImageMediaId: 41,
    videoUrl: '/test-slab.mp4',
    videoMediaId: 42,
  };
  await page.route('**/api/admin/slabs', (route) =>
    route.fulfill({
      json: {
        code: 0,
        data: [videoSlab],
      },
    }),
  );
  await page.route('**/api/admin/slabs/6', (route) => route.fulfill({ json: { code: 0, data: videoSlab } }));
  await page.reload();
  await page.setViewportSize({ width: 1280, height: 500 });
  await page
    .getByRole('row', { name: /视频大板/ })
    .getByText('编辑', { exact: true })
    .click();
  const dialog = page.locator('.slab-publish-page');
  const image = dialog.getByRole('button', { name: '1:1主图', exact: true });
  await image.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const scrollBeforeImagePreview = await page.evaluate(() => window.scrollY);
  expect(scrollBeforeImagePreview).toBeGreaterThan(0);
  await image.click();
  const imagePreview = page.locator('.t-dialog:visible').filter({ has: page.locator('img.upload-large-preview') });
  await expect(imagePreview.locator('img.upload-large-preview')).toHaveAttribute('src', '/test-slab.png');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBeforeImagePreview);
  await expect.poll(() => imagePreview.locator('img').evaluate((img) => img instanceof HTMLImageElement && img.naturalHeight)).toBe(2400);
  await expectStandardImagePreviewAndDismiss(page, imagePreview);
  await expect(imagePreview).not.toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBeforeImagePreview);
  const box = dialog.locator('.admin-media-upload[aria-label="播放商品视频"]');
  await box.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const scrollBeforePreview = await page.evaluate(() => window.scrollY);
  expect(scrollBeforePreview).toBeGreaterThan(0);
  let choosers = 0;
  page.on('filechooser', () => choosers++);
  await box.click({ position: { x: 8, y: 80 } });
  const player = page.locator('video.upload-large-preview');
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute('src', '/test-slab.mp4');
  await expect(player).toHaveJSProperty('videoHeight', 960);
  await expect(player).toHaveJSProperty('controls', true);
  await expectMediaToFit(page.locator('.t-dialog:visible').filter({ has: player }), player);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBeforePreview);
  expect(choosers).toBe(0);
  await page.locator('.t-dialog:visible').filter({ has: player }).locator('.t-dialog__close').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scrollBeforePreview);
  await box.hover();
  await box.locator('.t-icon-delete').click();
  await expect(box.locator('.t-icon-delete')).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await box.click({ position: { x: 8, y: 80 } });
  await chooser;
  expect(choosers).toBe(1);
});

test('发布尺寸实时计算只读面积，误差位于下一行', async ({ page }) => {
  await page.getByRole('button', { name: '发布商品', exact: true }).click();
  const form = page.locator('.slab-publish-page');
  await form.getByRole('link', { name: '基础信息', exact: true }).click();
  const dimensions = form.locator('.dimension-grid');
  const area = dimensions.locator('.t-form-item__area input');
  await expect(area).toBeDisabled();
  await expect(area).toHaveAttribute('placeholder', '');
  await expect(area).toHaveValue('');
  await dimensions.locator('.t-form-item__length input').fill('3000');
  await dimensions.locator('.t-form-item__width input').fill('2000');
  await expect(area).toHaveValue('6.00');
  await dimensions.locator('.t-form-item__height input').fill('20');
  await expect(area).toHaveValue('6.00');
  await dimensions.locator('.t-form-item__width input').fill('1700');
  await expect(area).toHaveValue('5.10');
  const areaBox = await dimensions.locator('.t-form-item__area').boundingBox();
  const toleranceBox = await dimensions.locator('.t-form-item__tolerance').boundingBox();
  expect(toleranceBox!.y).toBeGreaterThan(areaBox!.y);
  await dimensions.locator('.t-form-item__width input').fill('');
  await expect(area).toHaveValue('');
});

test('供应链发布大板时不展示库存且荒料编号不能只包含空格', async ({ page }) => {
  await page.getByRole('button', { name: '发布商品', exact: true }).click();
  const sales = page.locator('.slab-publish-page #slab-product-sales');
  await expect(sales.locator('.t-form-item__stock')).toHaveCount(0);
  await expect(sales.getByPlaceholder('请输入库存')).toHaveCount(0);
  const block = page.locator('.slab-publish-page .t-form-item__blockNo');
  await block.getByRole('textbox').fill('   ');
  await page.getByRole('button', { name: /^确认(?:新增|保存)$/, exact: true }).click();
  await expect(block.getByText('请输入荒料编号', { exact: true })).toBeVisible();
  await block.getByRole('textbox').fill('HL-100');
  await expect(block.getByText('请输入荒料编号', { exact: true })).toHaveCount(0);
  await expect(sales).not.toContainText('库存');
});

test('供应链回收站逐片放回，库存为零的转入已售完且不计入成功数', async ({ page }) => {
  const rows = [1, 0].map((stock, index) => ({
    id: 6201 + index,
    name: stock ? '可放回大板' : '已出库大板',
    serialNo: 'SAME',
    blockNo: 'HL-062',
    status: 'warehouse',
    sourceStatus: 'recycle',
    effectiveStatus: 'recycle',
    stock,
  }));
  const requests: unknown[] = [];
  await page.route('**/api/admin/slabs', (route) => route.fulfill({ json: { code: 0, data: rows } }));
  await page.route('**/api/admin/slabs/action-check', (route) => route.fulfill({ json: { code: 0, data: true } }));
  await page.route('**/api/admin/slabs/source-recovery', (route) => {
    requests.push(route.request().postDataJSON());
    for (const item of rows) item.sourceStatus = item.effectiveStatus = item.stock ? 'warehouse' : 'soldOut';
    return route.fulfill({ json: { code: 0, data: {
      total: 2,
      successCount: 1,
      failureCount: 1,
      failures: [{ id: 6202, code: 'MOVED_TO_SOLD_OUT', reason: '库存为 0，已移出回收站，转入“已售完”。' }],
    } } });
  });
  await page.reload();
  const main = page.getByRole('main');
  await main.getByText('回收站（2）', { exact: true }).click();
  await main.getByRole('row', { name: /已出库大板/ }).getByText('放回仓库', { exact: true }).click();
  const confirm = page.locator('.t-dialog:visible');
  await expect(confirm).toContainText('无法放回仓库，是否转入“已售完”？');
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  expect(requests).toHaveLength(0);
  await main.locator('thead .t-checkbox').first().click();
  await main.getByRole('button', { name: '批量放回仓库', exact: true }).click();
  await expect(confirm).toContainText('库存为 0 的大板将转入“已售完”');
  await confirm.getByRole('button', { name: /确认批量放回/ }).click();
  const result = page.locator('.t-dialog:visible').filter({ hasText: '批量放回仓库结果' });
  await expect(result).toContainText(/已放回仓库\s*1\s*件，未放回仓库\s*1\s*件/);
  await expect(result.getByRole('row').filter({ hasText: '转入“已售完”' })).toContainText('6202');
  expect(requests).toEqual([{ ids: expect.arrayContaining([6201, 6202]), allowSoldOut: true }]);
  await result.getByRole('button', { name: '确认', exact: true }).click();
  await expect(main.getByText('回收站（0）', { exact: true })).toBeVisible();
  await main.getByText('已售完（1）', { exact: true }).click();
  const soldOut = main.getByRole('row', { name: /已出库大板/ });
  await expect(soldOut.locator('.table-actions .t-link')).toHaveText(['详情']);
});
