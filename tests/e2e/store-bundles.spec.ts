import { expect, test } from '@playwright/test';
import type { Product } from '../../src/pages/store-bundles/bundleModel';

const productImage = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

test('套装编辑回显已选售完商品，查询后才筛选，取消保留列表', async ({ page }) => {
  const user = {
    id: 11,
    name: '测试店员',
    identityId: 8,
    tenantId: 1,
    storeId: 2,
    storeType: 'cityPartner',
    clientCode: 'admin',
    roles: ['STORE_ADMIN'],
    dataPermission: 'all',
    permissions: ['store.bundle-management.manage'],
  };
  const product: Product = {
    id: 'accessory:19',
    displayId: '19',
    name: '加厚透明防撞护角',
    kind: '配件',
    sourceStatus: '已售完',
    storeCategoryId: 3,
    categoryName: '家具配件 / 桌椅防护 / 护角',
    price: ['0.00', '0.00'],
  };
  const service: Product = {
    id: 'service:9',
    displayId: '9',
    name: '测试安装',
    kind: '服务',
    sourceStatus: '启用',
    price: ['4.56', '4.56'],
  };
  const catalogProducts = [product, service];
  const bundle = {
    id: 1,
    createdAt: '2026-01-01T10:00:00',
    shelf: 'warehouse',
    members: [
      { product, quantity: 2 },
      { product: service, quantity: 1 },
    ],
  };
  await page.addInitScript((u) => {
    localStorage.setItem('zdm-admin-user', JSON.stringify(u));
    localStorage.setItem('zdm-admin-token', 'test-token');
  }, user);
  await page.route('**/api/**', (route) => {
    const { pathname: path, searchParams } = new URL(route.request().url());
    let data: unknown = [];
    if (path.endsWith('/contexts')) data = [user];
    if (path.endsWith('/store-bundles/page'))
      data = {
        context: 'store-2',
        page: { bundles: searchParams.get('keyword') ? [] : [bundle], hits: searchParams.get('keyword') ? [{product,matches:[bundle]}] : [],
          total: 1, counts: { all: 1, warehouse: Number(bundle.shelf === 'warehouse'), selling: Number(bundle.shelf === 'selling'), recycle: 0 } },
      };
    if (path.endsWith('/store-bundles/products/accessory/19'))
      data = {
        context: 'store-2',
        product,
        canAdd: true,
        information: {
          editVersion: 'v1', productId: 19, name: product.name, storeCategoryId: 3, storeCategoryName: '护角',
          totalStock: 2, imageUrls: [productImage], attributes: [], attributeNames: {}, specDimensions: [],
          skus: [
            { skuId: 2, label: '零元规格', stock: 1, salePrice: 0 },
            { skuId: 1, label: '缺价规格', stock: 1, salePrice: null },
          ],
          specChanges: [{
            skuId: 3, state: 'removed', handled: false, snapshot: {
              skuPosition: 1, variant: { variantLabel: '原有规格', displayMode: 'single', stock: 1, salePrice: 10 },
            },
          }],
        },
      };
    if (path.endsWith('/store-bundles/save') && route.request().method() === 'POST') data = 42;
    if (path.endsWith('/store-bundles/catalog'))
      data = {
        context: 'store-2',
        categories: [
          { type: 'accessory', id: 1, parentId: null, name: '家具配件' },
          { type: 'accessory', id: 2, parentId: 1, name: '桌椅防护' },
          { type: 'accessory', id: 3, parentId: 2, name: '护角' },
          { type: 'finished', id: 10, parentId: null, name: '桌椅' },
          ...Array.from({ length: 160 }, (_, i) => ({
            type: 'finished', id: 11 + i, parentId: 10, name: `成品分类${i + 1}`,
          })),
        ],
        bundle: searchParams.get('bundleId') === '1' ? bundle : null,
        products: searchParams.get('creating') === 'true'
          ? catalogProducts.filter(p => p.sourceStatus === '已上架' || p.sourceStatus === '启用')
          : catalogProducts,
      };
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/store/bundle-management');
  const listTitle = page.locator('.bh-members-row').getByRole('button', { name: product.name, exact: true });
  await expect(listTitle).toBeVisible();
  const titleColor = await listTitle.evaluate(el => getComputedStyle(el).color);
  await listTitle.hover();
  await expect(listTitle).toHaveCSS('color', titleColor);
  await expect(page.locator('.bh-full-name-tip:visible')).toHaveText(product.name);
  await listTitle.click();
  const detailDrawer = page.locator('.t-drawer--open');
  await expect(detailDrawer.locator('.selection-sales-table tbody td:first-child')).toHaveText([
    '零元规格', '原有规格', '缺价规格',
  ]);
  await expect(detailDrawer.getByRole('columnheader', { name: '状态', exact: true })).toHaveCount(0);
  await expect(detailDrawer.locator('.media-stage')).toHaveCSS('background-color', 'rgb(243, 243, 243)');
  const detailImage = detailDrawer.locator('.media-stage > img');
  await expect(detailImage).toHaveCSS('object-fit', 'contain');
  await expect(detailImage).toHaveCSS('object-position', '50% 50%');
  await page.keyboard.press('Escape');
  await expect(page.locator('.t-drawer--open .selection-sales-table')).toHaveCount(0);
  await page.getByText('编辑', { exact: true }).click();
  const editor = page.locator('.ds-dialog:visible'),
    cards = editor.locator('.ds-card');
  await expect(cards).toHaveCount(2);
  const selectedProduct = editor.locator('[data-member="accessory:19"]');
  const { thumbnailGap, nameGap, standardGap } = await selectedProduct.evaluate(row => {
    const thumbnail = row.querySelector('.ds-pull .bo-thumb')!.getBoundingClientRect();
    const tag = row.querySelector('.t-tag')!.getBoundingClientRect();
    const name = row.querySelector('.bh-product-name--fit')!.getBoundingClientRect();
    const product = row.querySelector('.t-tag')!.parentElement!;
    return {
      thumbnailGap: tag.left - thumbnail.right,
      nameGap: name.left - tag.right,
      standardGap: parseFloat(getComputedStyle(product).columnGap),
    };
  });
  expect(thumbnailGap).toBeCloseTo(standardGap, 0);
  expect(nameGap).toBeCloseTo(standardGap, 0);
  const editableQuantity = editor.getByRole('group', { name: product.name + '默认数量' }).getByRole('textbox');
  const totalQuantity = editor.getByRole('status', { name: '数量合计' });
  await expect(editableQuantity).toHaveValue('2');
  await editableQuantity.fill('11');
  await editableQuantity.press('.');
  await expect(editableQuantity).toHaveValue('11');
  await editableQuantity.selectText();
  for (const invalid of ['1.5', '-1', '0']) {
    const pasted = await editableQuantity.evaluate((input, text) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData('text/plain', text);
      return input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }));
    }, invalid);
    expect(pasted).toBe(false);
  }
  await editableQuantity.fill('1e3');
  await expect(editableQuantity).toHaveValue('11');
  await expect(totalQuantity).toHaveText('12');
  await editableQuantity.fill('');
  await expect(editableQuantity).toHaveValue('');
  await editableQuantity.press('Tab');
  await expect(editableQuantity).toHaveValue('1');
  await editableQuantity.press('ArrowDown');
  await expect(editableQuantity).toHaveValue('1');
  await expect(totalQuantity).toHaveText('2');
  const serviceCard = cards.filter({ hasText: service.name });
  await expect(serviceCard.locator('.bo-name')).toHaveText(service.name);
  await expect(serviceCard.locator('.bo-name')).toHaveAccessibleName(service.name);
  await expect(serviceCard.locator('.bo-meta')).toHaveCount(0);
  await expect(serviceCard.locator('.ds-card-price')).toHaveText('¥4.56');
  const stockCard = cards.filter({ hasText: product.name });
  await expect(stockCard.locator('.bo-name')).toHaveText(product.name);
  await expect(stockCard.locator('.bo-meta')).toHaveText('护角');
  await expect(cards.filter({ hasText: product.name })).toContainText('已挑选');
  await expect(cards.filter({ hasText: product.name })).toContainText('已售完');
  await cards.filter({ hasText: product.name }).click();
  const sales = page.locator('.t-drawer--open .selection-sales-table');
  const missing = sales.getByText('¥缺价', { exact: true });
  const zero = sales.getByText('¥0.00', { exact: true });
  await expect(missing).toHaveClass(/bh-warning-text/);
  await expect(zero).toBeVisible();
  expect(await missing.evaluate((el) => getComputedStyle(el).color))
    .not.toBe(await zero.evaluate((el) => getComputedStyle(el).color));
  await page.keyboard.press('Escape');
  await expect(sales).toHaveCount(0);
  await editor.getByRole('region', { name: '已选商品' })
    .getByRole('button', { name: product.name, exact: true }).click();
  await expect(sales).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sales).toHaveCount(0);
  const types = editor.getByRole('radiogroup', { name: '商品类型' });
  const tabs = types.locator('label');
  await expect(tabs).toHaveText(['全部', '成品', '配件', '服务']);
  await expect(types.getByRole('radio', { name: '全部' })).toBeChecked();
  const toolbar = editor.getByRole('search', { name: '待选商品查询' });
  const row = toolbar.locator('.ds-query-row');
  const verticalOverlap = () => row.evaluate(element => {
    const controls = Array.from(element.querySelectorAll('.ds-kind-tabs, .t-form__item, .ds-query-actions button'),
      control => control.getBoundingClientRect());
    return Math.min(...controls.map(box => box.bottom)) - Math.max(...controls.map(box => box.top));
  });

  // 统一按实际页面宽度验收。经典滚动条会占用视口空间，覆盖式滚动条不会。
  const scrollbarGutter = await page.evaluate(() => innerWidth - document.documentElement.getBoundingClientRect().width);
  for (const width of [1694, 1280]) {
    await page.setViewportSize({ width: width + scrollbarGutter, height: 860 });
    await expect.poll(() => page.evaluate(() => document.documentElement.getBoundingClientRect().width)).toBe(width);
    await expect.poll(verticalOverlap).toBeGreaterThan(0);
    await expect.poll(() => row.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
  }

  // 窗口本身宽 1280px 时也要同排，内容超过可用宽度时最末的操作仍可完整触达。
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect.poll(verticalOverlap).toBeGreaterThan(0);
  await row.evaluate(element => element.scrollTo({ left: element.scrollWidth, behavior: 'instant' }));
  const reset = toolbar.getByRole('button', { name: '重置', exact: true });
  await expect.poll(() => reset.evaluate(button => {
    const bounds = button.getBoundingClientRect();
    const visible = button.closest('.ds-query-row')!.getBoundingClientRect();
    return bounds.left >= visible.left && bounds.right <= visible.right;
  })).toBe(true);
  await row.evaluate(element => element.scrollTo({ left: 0, behavior: 'instant' }));
  const term = editor.getByPlaceholder('请输入商品名称/ID');
  const stock = editor.locator('label.t-checkbox').filter({ hasText: '仅看有货' });
  const categoryInput = editor.getByPlaceholder('请选择门店分类');
  const categories = editor.locator('.selection-category-panel:visible');
  await categoryInput.click();
  for (const width of [1694, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await expect.poll(() => categories.evaluate(panel => {
      const editor = panel.closest('.ds-dialog')!;
      const field = editor.querySelector('.ds-category-input')!.getBoundingClientRect();
      const catalog = editor.querySelector('.ds-catalog-pane')!.getBoundingClientRect();
      const rect = panel.getBoundingClientRect();
      const leaves = Array.from(panel.querySelectorAll('.flat-leaves button'), el => el.getBoundingClientRect());
      return Math.abs(rect.left - field.left) <= 1
        && rect.right <= document.documentElement.clientWidth - 12
        && leaves.some(leaf => leaf.left > catalog.right && panel.contains(document.elementFromPoint(leaf.x + 1, leaf.y + 1)))
        && leaves.at(-1)!.top > leaves[0].top;
    })).toBe(true);
  }
  const contents = categories.locator('.catalog-hover-content');
  await expect(contents).toHaveCSS('scrollbar-width', 'none');
  await contents.hover();
  await page.mouse.wheel(0, 250);
  await expect.poll(() => contents.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await categories.getByRole('tab', { name: '配件' }).hover();
  await expect(categories.getByRole('button', { name: '护角', exact: true })).toBeVisible();
  await expect.poll(() => categories.evaluate(panel =>
    panel.getBoundingClientRect().right < panel.closest('.ds-catalog-pane')!.getBoundingClientRect().right,
  )).toBe(true);
  await page.keyboard.press('Escape');
  await stock.click();
  await term.fill(product.displayId);
  await expect(editor.locator('.ds-product-suggestion:visible')).toHaveText(product.displayId + ' ' + product.name);
  await editor.getByRole('button', { name: '查询', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first().locator('.bo-name')).toHaveText(product.name);
  await editor.getByRole('button', { name: '重置', exact: true }).click();
  await stock.click();
  await term.fill('9');
  await expect(editor.locator('.ds-product-suggestion:visible')).toHaveCount(2);
  await tabs.getByText('配件', { exact: true }).click();
  await term.click();
  await expect(editor.locator('.ds-product-suggestion:visible')).toHaveCount(1);
  await expect(editor.locator('.ds-product-suggestion:visible')).toContainText(product.name);
  await categoryInput.click();
  await expect(categories.getByRole('tab')).toHaveCount(1);
  await categories.getByRole('button', { name: '护角', exact: true }).click();
  await term.fill('安装');
  await expect(cards).toHaveCount(1);
  await editor.getByRole('button', { name: '查询', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await tabs.getByText('成品', { exact: true }).click();
  await expect(editor.getByPlaceholder('请选择门店分类')).toHaveValue('');
  await tabs.getByText('服务', { exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(service.name);
  await editor.getByRole('button', { name: '重置', exact: true }).click();
  await expect(term).toHaveValue('');
  await expect(stock.locator('input')).toBeChecked();
  await expect(cards).toHaveCount(1);
  await tabs.getByText('全部', { exact: true }).click();
  await editor.getByPlaceholder('请输入商品名称/ID').fill('安装');
  await expect(cards).toHaveCount(2);
  await editor.getByRole('button', { name: '查询', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText(service.name);
  await expect(editor.locator('.ds-members-pane')).toContainText(product.name);
  await expect(editor.locator('.ds-receipt-total')).toContainText('¥4.56');
  await editor.getByRole('button', { name: '取消', exact: true }).click();
  await expect(editor).toHaveCount(0);
  const longName = '定制安装' + '石材餐桌加厚面板'.repeat(5);
  const extremeName = '定制安装' + '特'.repeat(140);
  catalogProducts.push(...Array.from({ length: 14 }, (_, i) => ({
    ...service,
    id: 'service:' + (100 + i),
    displayId: String(298868041720 + i),
    name: [longName, extremeName][i] ?? '定制安装' + i,
  })));
  await page.getByRole('button', { name: '新增组合套装' }).click();
  await expect(cards).toHaveCount(15);
  await term.fill('石材餐桌');
  const popup = editor.locator('.ds-catalog-suggestions-popup:visible');
  const option = popup.locator('.ds-catalog-suggestion');
  await expect(option).toHaveText('298868041720 ' + longName);
  const longWidth = await popup.evaluate(el => el.getBoundingClientRect().width);
  expect(longWidth).toBeGreaterThan(440);
  await term.fill('定制安装12');
  await expect(option).toHaveCount(1);
  await expect.poll(() => popup.evaluate(el => el.getBoundingClientRect().width)).toBeLessThan(longWidth);
  await term.fill('定制安装');
  await expect(option).toHaveCount(14);
  const scroller = popup.locator('.t-popup__content');
  await expect(scroller).toHaveCSS('scrollbar-width', 'none');
  await expect.poll(() => popup.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.left >= 11 && rect.right <= document.documentElement.clientWidth - 11;
  })).toBe(true);
  await expect.poll(() => option.nth(1).evaluate(el =>
    el.clientHeight > parseFloat(getComputedStyle(el).lineHeight) && el.scrollWidth <= el.clientWidth
      && el.closest('li')!.clientHeight >= el.clientHeight,
  )).toBe(true);
  await scroller.hover();
  await page.mouse.wheel(0, 400);
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await option.last().click();
  await expect(term).toHaveValue('定制安装13');
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);

  await page.getByRole('button', { name: '新增组合套装' }).click();
  const members = editor.getByRole('region', { name: '已选商品' });
  const catalog = editor.getByRole('region', { name: '待选商品' });
  const receipt = editor.getByRole('region', { name: '价格明细' });
  const columnPositions = () => receipt.getByRole('columnheader').evaluateAll(headers =>
    headers.map(header => header.getBoundingClientRect().left),
  );
  await expect(receipt.getByRole('columnheader')).toHaveCount(4);
  const defaultColumns = await columnPositions();
  const longNamedCard = cards.filter({ has: page.getByLabel(longName, { exact: true }) });
  await longNamedCard.dragTo(members);
  await expect(members.getByRole('columnheader')).toHaveText(['', '商品', '默认数量']);
  const memberRow = members.getByRole('row').filter({ has: page.getByLabel(longName, { exact: true }) });
  await expect(memberRow.getByRole('button', { name: '移出' + longName })).toHaveCount(0);
  const memberTitle = memberRow.locator('.bh-product-name--fit');
  const receiptRow = receipt.getByRole('row').filter({ has: page.getByLabel(longName, { exact: true }) });
  const receiptTitle = receiptRow.locator('.bh-product-name--fit');
  for (const title of [memberTitle, receiptTitle]) {
    await expect(title).toHaveText(/^.{7,}\.\.\.$/u);
    await expect(title).toHaveCSS('white-space', 'nowrap');
    await title.hover();
    const tip = page.locator('.bh-full-name-tip:visible');
    await expect(tip).toHaveText(longName);
    const titleBox = await title.boundingBox();
    const tipBox = await tip.boundingBox();
    expect(tipBox!.y).toBeGreaterThan(titleBox!.y + titleBox!.height - 1);
    await members.getByRole('columnheader', { name: '默认数量' }).hover();
    await expect(tip).toHaveCount(0);
  }
  await expect.poll(columnPositions).not.toEqual(defaultColumns);
  const receiptTitleBox = await receiptTitle.boundingBox();
  const unitPrice = receiptRow.getByRole('cell').nth(1).getByText('¥4.56', { exact: true });
  const unitPriceBox = await unitPrice.boundingBox();
  expect(unitPriceBox!.x).toBeGreaterThan(receiptTitleBox!.x + receiptTitleBox!.width);
  const narrowTitle = await receiptTitle.innerText();
  await page.setViewportSize({ width: 1694, height: 860 });
  await expect.poll(async () => (await receiptTitle.innerText()).length).toBeGreaterThan(narrowTitle.length);
  await page.setViewportSize({ width: 1280, height: 860 });
  await memberRow.locator('.ds-pull').dragTo(catalog);
  await expect(members).toContainText('0 款');
  await expect(longNamedCard.locator('.ds-picked')).toHaveCount(0);
  await expect.poll(columnPositions).toEqual(defaultColumns);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);

  const availableProduct: Product = {
    ...product,
    id: 'accessory:10',
    name: '测试可选配件',
    sourceStatus: '已上架',
    image: productImage,
    price: ['123456789.01', '987654321.09'],
  };
  catalogProducts.push(availableProduct, {
    ...availableProduct, id: 'accessory:11', name: '测试仓库配件', sourceStatus: '仓库中',
  });
  const createCatalog = page.waitForRequest(request => new URL(request.url()).pathname.endsWith('/store-bundles/catalog'));
  await page.getByRole('button', { name: '新增组合套装' }).click();
  expect(new URL((await createCatalog).url()).searchParams.get('creating')).toBe('true');
  await expect(cards.filter({ hasText: '测试仓库配件' })).toHaveCount(0);
  await expect(cards.filter({ hasText: product.name })).toHaveCount(0);
  await expect(editor.getByText('仅看有货', { exact: true })).toHaveCount(0);
  const photo = cards.filter({ hasText: availableProduct.name }).locator('.bo-thumb img');
  await expect(photo).toHaveCSS('object-fit', 'contain');
  const photoBox = await photo.locator('..').boundingBox();
  expect(Math.abs(photoBox!.height - Math.min(photoBox!.width, 220))).toBeLessThanOrEqual(1);
  await cards.filter({ hasText: service.name }).dragTo(members);
  await expect.poll(columnPositions).toEqual(defaultColumns);
  const shortNameWidth = await receipt.getByRole('columnheader', { name: '商品名称' }).evaluate(
    header => header.getBoundingClientRect().width / header.closest('table')!.getBoundingClientRect().width,
  );
  expect(shortNameWidth).toBeLessThan(1 / 3);
  const rowWidthDifferences = await receipt.locator('table').evaluate(table => {
    const rightEdge = table.closest('.ds-receipt')!.getBoundingClientRect().right;
    return Array.from(table.querySelectorAll('tr'), row => Math.abs(row.getBoundingClientRect().right - rightEdge));
  });
  expect(Math.max(...rowWidthDifferences)).toBeLessThan(1);
  const columnGaps = await receipt.getByRole('columnheader').evaluateAll(headers =>
    headers.slice(1).map((header, index) =>
      header.getBoundingClientRect().left - headers[index].getBoundingClientRect().right,
    ),
  );
  expect(Math.min(...columnGaps)).toBeGreaterThan(0);
  expect(Math.max(...columnGaps) - Math.min(...columnGaps)).toBeLessThan(1);
  await expect(receipt.getByLabel(service.name, { exact: true })).toHaveText(service.name);
  await cards.filter({ hasText: availableProduct.name }).dragTo(members);
  await expect(members).toContainText('2 款');
  const newQuantity = members.getByRole('group', { name: availableProduct.name + '默认数量' }).getByRole('textbox');
  await expect(newQuantity).toHaveValue('1');
  await newQuantity.fill('12345');
  const priceRow = receipt.getByRole('row').filter({ has: page.getByLabel(availableProduct.name, { exact: true }) });
  await expect(priceRow.getByRole('cell').nth(1)).toHaveText('¥123,456,789.01～987,654,321.09');
  await expect(priceRow.getByRole('cell').nth(2)).toHaveText('12345');
  await expect(priceRow.getByRole('cell').nth(3)).toHaveText('¥1,524,074,060,328.45～12,192,592,593,856.05');
  const numericCells = await priceRow.getByRole('cell').evaluateAll(cells =>
    cells.slice(1).map(cell => ({ whiteSpace: getComputedStyle(cell).whiteSpace, fits: cell.scrollWidth <= cell.clientWidth })),
  );
  expect(numericCells).toEqual(Array(3).fill({ whiteSpace: 'nowrap', fits: true }));
  const adjustedColumns = await columnPositions();
  expect(adjustedColumns).not.toEqual(defaultColumns);
  await newQuantity.fill('1234');
  await expect(priceRow.getByRole('cell').nth(2)).toHaveText('1234');
  await expect.poll(columnPositions).toEqual(adjustedColumns);
  await newQuantity.fill('');
  const saveRequest = page.waitForRequest(request =>
    request.url().endsWith('/store-bundles/save') && request.method() === 'POST',
  );
  await editor.getByRole('button', { name: '确认新增', exact: true }).click();
  expect((await saveRequest).postDataJSON().members).toContainEqual({ id: availableProduct.id, quantity: 1 });
  await expect(page.getByText('已新增“组合套装”', { exact: true })).toBeVisible();
  await expect(members).toContainText('0 款');
  await expect(members).not.toContainText(service.name);
  await expect(members).not.toContainText('定制安装13');
  await expect(editor.locator('.ds-receipt-total').getByRole('status', { name: '数量合计' })).toHaveText('-');
  await cards.filter({ hasText: service.name }).dragTo(members);
  await expect(members).toContainText('1 款');
  await editor.getByRole('button', { name: '退出（或按ESC键）', exact: true }).click();
  await expect(editor).toHaveCount(0);

  await page.getByPlaceholder('请输入商品名称/ID').fill('护角');
  await page.getByRole('button',{name:'查询',exact:true}).click();
  await expect(page.locator('.bh-hit-summary')).toContainText('1 套关联');
  await expect(page.locator('.bh-members-row')).toContainText(service.name);
  await page.locator('thead .t-checkbox__input').click();
  await expect(page.getByRole('checkbox',{name:'全选本页套装'})).toBeChecked();
  await expect(page.getByRole('button',{name:'批量删除'})).toBeEnabled();

  product.sourceStatus = '仓库中';
  bundle.shelf = 'selling';
  await page.getByRole('button', { name: '重置', exact: true }).click();
  const unavailable = page.locator('.bh-members-row .bh-member--unavailable');
  await expect(unavailable).toHaveCount(1);
  await expect(page.getByText('已上架', { exact: true })).toBeVisible();
  await page.getByPlaceholder('请输入商品名称/ID').fill('护角');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.locator('.bh-hit-summary .bh-member--unavailable')).toHaveCount(1);
  await expect(unavailable).toHaveCount(1);
  await expect(unavailable).toContainText('×2');
  await unavailable.hover();
  await expect(page.locator('.bh-unavailable-tip:visible')).toContainText('该商品已放入仓库');
  await page.getByText('编辑', { exact: true }).click();
  await expect(selectedProduct.locator('.bo-product--inactive').first()).toHaveAttribute('title', '该商品已放入仓库');
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);

  product.sourceStatus = '已上架';
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(page.locator('.bh-hit-summary')).toHaveCount(0);
  await expect(listTitle).toHaveAttribute('aria-description', '查看商品详情');
  await expect(unavailable).toHaveCount(0);
});

test('套装详情按供应链规格顺序显示，编辑读取本店最新数据', async ({ page }) => {
  const user = {
    id: 11, name: '店员', identityId: 8, tenantId: 1, storeId: 2, storeType: 'cityPartner', clientCode: 'admin',
    roles: ['STORE_ADMIN'], dataPermission: 'all', permissions: ['store.bundle-management.manage'],
  };
  const product: Product = {
    id: 'accessory:53', displayId: '53', kind: '配件', name: '桌架', sourceStatus: '已上架',
    storeCategoryId: 3, categoryName: '桌腿', price: ['120.00', '120.00'],
  };
  const bundle = { id: 44, shelf: 'warehouse', createdAt: '2026-01-01T10:00:00', members: [{ product, quantity: 2 }] };
  let removedByStore = false;
  let current: Product = product;
  await page.addInitScript((identity) => {
    localStorage.setItem('zdm-admin-user', JSON.stringify(identity));
    localStorage.setItem('zdm-admin-token', 'test-token');
  }, user);
  await page.route('**/api/**', (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    let data: unknown = [];
    if (pathname.endsWith('/contexts')) data = [user];
    if (pathname.endsWith('/store-bundles/page')) data = {
      context: 'store-2', page: { bundles: [bundle], hits: [], total: 1, counts: { all: 1, warehouse: 1, selling: 0, recycle: 0 } },
    };
    if (pathname.endsWith('/store-bundles/catalog')) data = {
      context: 'store-2',
      categories: [{ type: 'accessory', id: 3, parentId: null, name: '桌腿' }],
      products: current.sourceStatus === '已上架' ? [current] : [],
      bundle: searchParams.get('bundleId') === '44' ? { ...bundle, members: [{ product: current, quantity: 2 }] } : null,
    };
    if (pathname.endsWith('/store-bundles/products/accessory/53')) data = {
      context: 'store-2', product: current, canAdd: current.sourceStatus === '已上架',
      information: {
        productId: 53, storeCategoryId: 3, storeCategoryName: '桌腿', totalStock: 1, imageUrls: [productImage],
        attributes: [], attributeNames: {},
        specDimensions: [
          { key: 'attribute_57', name: '销售属性1（共享）', values: ['选项2', '选项1'] },
          { key: 'attribute_58', name: '销售属性2（共享）', values: ['2', '1', '3.00'] },
        ],
        skus: [
          ['选项2', '2'], ['选项2', '1'], ['选项1', '2'], ['选项1', '1'], ['选项1', '3.00'],
        ].map(([group, value], index) => ({
          skuId: index + 1, label: group + ' / ' + value, stock: 1, salePrice: 120, displayMode: 'layered',
          salesAttributes: { attribute_57: group, attribute_58: value },
        })),
        specChanges: [{
          skuId: 6, state: 'removed', handled: removedByStore, supplierRemoved: true,
          snapshot: {
            skuPosition: 5,
            dimensions: [
              { key: 'attribute_57', name: '销售属性1（共享）', values: ['选项2'], valuePosition: 0 },
              { key: 'attribute_58', name: '销售属性2（共享）', values: ['3.00'], valuePosition: 2 },
            ],
            variant: { variantLabel: '选项2 / 3.00', stock: 1, displayMode: 'layered', salePrice: 180,
              salesAttributes: { attribute_57: '选项2', attribute_58: '3.00' } },
          },
        }],
      },
    };
    return route.fulfill({ json: { code: 0, data } });
  });
  await page.goto('/store/bundle-management');
  const detail = page.locator('.t-drawer--open .selection-sales-table');
  const pending = detail.getByRole('row')
    .filter({ has: page.getByRole('cell', { name: '选项2', exact: true }) })
    .filter({ has: page.getByRole('cell', { name: '3.00', exact: true }) });
  const verifySpecifications = async () => {
    await expect(detail.getByRole('columnheader')).toHaveText([
      '销售属性1（共享）', '销售属性2（共享）', '价格', '可供库存',
    ]);
    await expect(detail.locator('tbody td:nth-child(-n+2)')).toHaveText([
      '选项2', '2', '选项2', '1', '选项2', '3.00',
      '选项1', '2', '选项1', '1', '选项1', '3.00',
    ]);
    await expect(pending).toContainText('¥180.00');
    await expect(detail.getByText('待门店处理', { exact: true })).toHaveCount(0);
  };
  await page.locator('.bh-members-row').getByRole('button', { name: product.name }).click();
  await verifySpecifications();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '新增组合套装' }).click();
  const card = page.locator('.ds-card').filter({ hasText: product.name });
  await card.click();
  await verifySpecifications();
  await page.keyboard.press('Escape');
  removedByStore = true;
  await card.click();
  await expect(detail.getByText('1', { exact: true }).first()).toBeVisible();
  await expect(pending).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await page.addStyleTag({ content: '.ds-editor-leave-active { transition-duration: 2s !important; }' });
  await page.keyboard.press('Escape');
  await expect(page.locator('.bh-editor-layer')).toHaveClass(/ds-editor-leave-active/);

  current = { ...product, sourceStatus: '已放入仓库', price: ['135.00', '135.00'] };
  const refresh = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname.endsWith('/store-bundles/catalog') && url.searchParams.get('bundleId') === '44';
  });
  await page.getByText('编辑', { exact: true }).click();
  expect((await (await refresh).json()).data.bundle.members[0].product).toEqual(current);
  const member = page.locator('[data-member="accessory:53"]');
  await expect(page.locator('.ds-receipt-total')).toContainText('¥270.00');
  await expect(member.locator('.bo-product--inactive').first()).toHaveAttribute('title', '该商品已放入仓库');
  await expect(member.getByRole('group', { name: '桌架默认数量' }).getByRole('textbox')).toHaveValue('2');
});
