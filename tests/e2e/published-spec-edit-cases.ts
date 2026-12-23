import { waitForOpenedDialog } from './dialog-confirmation';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectRemovedSpecRowStyle } from './price-table-feedback';

type SpecMode = 'single' | 'layered';

function specRowHeights(rows: Locator) {
  return rows.evaluateAll((elements) =>
    elements.map((element) => Math.round(element.getBoundingClientRect().height)),
  );
}

function actionTextInset(action: Locator) {
  return action.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element.querySelector('.t-button__text') ?? element);
    const actionCell = element.closest('.spec-row-action')!;
    return range.getBoundingClientRect().left - actionCell.getBoundingClientRect().left;
  });
}

async function expectSpecCancelStyle(cancel: Locator, otherAction: Locator) {
  await expect(cancel).toHaveClass(/t-button--theme-default/);
  await expect(cancel).toHaveClass(/t-button--variant-text/);
  await expect(cancel).toHaveCSS('color', 'rgba(0, 0, 0, 0.6)');
  const actionFontSize = await otherAction.evaluate((element) => getComputedStyle(element).fontSize);
  await expect(cancel).toHaveCSS('font-size', actionFontSize);
  await expect.poll(async () => {
    const [cancelInset, actionInset] = await Promise.all([actionTextInset(cancel), actionTextInset(otherAction)]);
    return cancelInset - actionInset;
  }).toBeCloseTo(0, 0);
}

async function expectOperationColumnFits(table: Locator) {
  await expect.poll(() => table.evaluate((element) => {
    const header = element.querySelector('thead tr > th:last-child')!;
    const range = document.createRange();
    range.selectNodeContents(header);
    const widthWithInsets = (cell: Element, contentWidth: number) => {
      const style = getComputedStyle(cell);
      return contentWidth + Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
        + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.borderRightWidth);
    };
    const actionWidths = Array.from(element.querySelectorAll('.spec-row-action > :first-child'), (action) =>
      widthWithInsets(action.closest('td')!, action.getBoundingClientRect().width));
    const expectedWidth = Math.max(widthWithInsets(header, range.getBoundingClientRect().width), ...actionWidths);
    return Math.abs(header.getBoundingClientRect().width - expectedWidth);
  })).toBeLessThanOrEqual(2);
}

export function registerPublishedSpecEditTests(openEditor: (page: Page, mode: SpecMode, groupedDepth?: 2 | 3, archivedFirst?: boolean, sharedLeaf?: boolean, retiredLeaf?: boolean, retiredGroup?: boolean) => Promise<Locator>) {
  for (const mode of ['single', 'layered'] as const) {
    test(`supplier spec image follows the selected value and opens its preview (${mode})`, async ({ page }) => {
      const layered = mode === 'layered';
      const dialog = await openEditor(page, mode, layered ? 2 : undefined);
      await waitForOpenedDialog(dialog);
      const url = '/api/open/media/spec-image-test';
      await page.route('**/api/admin/*-products/media**', (route) =>
        route.fulfill({ json: { code: 0, data: { id: 501, url, mediaType: 'image', mimeType: 'image/png' } } }),
      );
      await page.route('**' + url, (route) => route.fulfill({ path: 'src/pages/store-services/default-image.png' }));
      if (layered) {
        const groups = dialog.locator('.spec-group');
        await expect(dialog.locator('.picture')).toHaveCount(0);
        await groups.first().getByText('添加图片').click();
        await expect(groups.last().getByRole('checkbox')).toBeDisabled();
        await expect(groups.last().locator('.picture')).toHaveCount(0);
      }
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      const cell = page.locator('.spec-table-block .list-picture').first();
      await expect(cell.getByRole('button')).toBeEnabled();
      await page.getByRole('button', { name: '编辑规格', exact: true }).click();
      await waitForOpenedDialog(dialog);
      if (layered) await expect(dialog.locator('.spec-group').first().getByRole('checkbox')).toBeChecked();
      const picture = dialog.locator('.picture').first();
      await picture.locator('input[type=file]').setInputFiles('src/pages/store-services/default-image.png');
      await expect(picture.locator('img')).toHaveAttribute('src', url);
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      const thumbnails = table.locator('.spec-thumbnail');
      const thumb = cell.locator('.spec-thumbnail');
      // Three white SKUs share one editable first-level cell. The other color stays empty.
      await expect(thumbnails).toHaveCount(1);
      if (layered) {
        await expect(table.locator('.list-picture')).toHaveCount(2);
        await expect(table.locator('td:has(.spec-thumbnail)')).toHaveAttribute('rowspan', '3');
      }
      await expect(thumb).toHaveAccessibleName(layered ? '查看白色大图' : '查看标准款大图');
      await thumb.click();
      const preview = page.locator('.zdm-media-preview:visible');
      await expect(preview.locator('img')).toHaveAttribute('src', url);
      await preview.locator('.t-dialog__close').click();
      await thumb.hover();
      await page.locator('.list-actions:visible').getByText('删除', { exact: true }).click();
      await expect(thumb).toHaveCount(0);
      await expect(thumbnails).toHaveCount(0);
      const replacement = url + '-sku';
      await page.route('**' + replacement, route => route.fulfill({ path: 'src/pages/store-services/default-image.png' }));
      await page.route('**/api/admin/*-products/media**', route =>
        route.fulfill({ json: { code: 0, data: { id: 502, url: replacement, mediaType: 'image', mimeType: 'image/png' } } }));
      await cell.locator('input[type=file]').setInputFiles('src/pages/store-services/default-image.png');
      await expect(thumb.locator('img')).toHaveAttribute('src', replacement);
      if (layered) {
        await expect(thumbnails).toHaveCount(1);
        await expect(table.locator('.list-picture').last().locator('img')).toHaveCount(0);
      }
      await page.getByRole('button', { name: '编辑规格', exact: true }).click();
      await waitForOpenedDialog(dialog);
      if (layered) await expect(picture.locator('img')).toHaveCount(0);
      else await expect(picture.locator('img')).toHaveAttribute('src', replacement);
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      await expect(thumb.locator('img')).toHaveAttribute('src', replacement);
      const saving = page.waitForRequest((req) => req.method() === 'PUT' && req.url().endsWith('products/95/edit'));
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const { variants, specDimensions } = (await saving).postDataJSON();
      if (layered) expect(specDimensions[0].withImage).toBe(true);
      for (const row of variants) {
        if (layered ? row.salesAttributes.attribute_2 === '白色' : row.id === 951) {
          expect(row.specImage).toEqual({ field: layered ? 'attribute_2' : 'specText', mediaId: 502 });
        } else {
          expect(row.specImage).toBeUndefined();
        }
      }
    });
  }

  for (const depth of [1, 2, 3] as const) {
    test(`published ${depth}-layer drag sorting preserves saved SKUs and locked values`, async ({ page }) => {
      const dialog = depth === 1 ? await openEditor(page, 'single') : await openEditor(page, 'layered', depth);
      await waitForOpenedDialog(dialog);
      const layerOrder = depth === 2 ? ['尺寸', '颜色'] : ['说明', '颜色', '尺寸'];
      const values = depth === 1
        ? dialog.locator('.single-spec-row')
        : dialog.locator('.spec-group').filter({ hasText: layerOrder[0] }).locator('.layered-value-row');
      if (depth !== 1) {
        const groups = dialog.locator('.spec-group');
        const source = depth === 2
          ? dialog.locator('.spec-attr-tag').filter({ hasText: layerOrder[0] })
          : groups.last().locator('.spec-group-head');
        await source.dragTo(groups.first().locator('.spec-group-head'), { steps: 8 });
        await expect(dialog.locator('.spec-group-title')).toHaveText(layerOrder);
      }
      await expect(values.first().getByRole('textbox')).toBeDisabled();
      const remove = values.first().getByRole('button', { name: depth === 1 ? '删除规格项' : '删除属性值', exact: true });
      if (depth === 1) await expect(remove).toBeDisabled();
      else await expect(remove).toBeEnabled();
      const source = depth === 1 ? values.last() : values.first();
      const destination = depth === 1 ? values.first() : values.last();
      await source.locator('.spec-value-drag-handle').dragTo(destination, { targetPosition: { x: 10, y: 10 } });
      const expectedValues = depth === 1 ? ['加长款', '标准款'] : depth === 2 ? ['小号', '中号', '大号'] : ['乙', '甲'];
      for (const [index, value] of expectedValues.entries()) {
        await expect(values.nth(index).getByRole('textbox')).toHaveValue(value);
      }
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      const saving = page.waitForRequest((request) =>
        request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
      );
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const { variants, specDimensions } = (await saving).postDataJSON();
      const expectedIds = depth === 1 ? [952, 951] : depth === 2 ? [952, 954, 953, 951, 955] : [952, 954, 951, 953];
      expect(variants).toEqual(expectedIds.map((id) => expect.objectContaining({
        id,
        costPrice: depth === 1 && id === 952 ? 20 : 10,
        stock: depth === 1 && id === 952 ? 3 : 2,
      })));
      expect(specDimensions.map((dimension: { name: string }) => dimension.name)).toEqual(depth === 1 ? [] : layerOrder);
      if (depth !== 1) expect(specDimensions[0].values).toEqual(expectedValues);
    });
  }

  for (const depth of [2, 3] as const) {
    test(`published ${depth}-layer specification hides the first group after its last child is removed`, async ({ page }) => {
      const dialog = await openEditor(page, 'layered', depth);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      const firstGroup = table.getByRole('cell', { name: '白色', exact: true });
      const remove = table.getByText('删除', { exact: true });
      await remove.first().click();
      await remove.first().click();
      await expect(firstGroup).toBeVisible();
      await remove.first().click();
      await expect(firstGroup).toHaveCount(0);
      await expect(table.getByRole('cell', { name: '黑色', exact: true })).toBeVisible();
      await expect(table.locator('tbody tr')).toHaveCount(depth === 2 ? 2 : 1);
    });

    test(`published ${depth}-layer specification colors include merged cells`, async ({ page }) => {
      const dialog = await openEditor(page, 'layered', depth);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      const rows = table.locator('tbody tr');
      const initialCount = depth === 2 ? 5 : 4;
      await expect(rows).toHaveCount(initialCount);
      const [height] = await specRowHeights(rows);
      const expectedHeights = Array(initialCount).fill(height);
      expect(await specRowHeights(rows)).toEqual(expectedHeights);
      await rows.nth(0).getByText('删除', { exact: true }).click();
      await rows.nth(1).getByText('删除', { exact: true }).click();
      await page.mouse.move(0, 0);
      const first = rows.nth(0);
      const group = table.getByRole('cell', { name: '白色', exact: true });
      await expect(group).toHaveCount(1);
      await expect(group).toHaveAttribute('rowspan', '3');
      await expect(group).toHaveClass(/spec-mixed-shared-cell/);
      await expect(group).not.toHaveCSS('background-color', 'rgb(243, 243, 243)');
      await expect(first.locator('td[rowspan="2"]')).toHaveCount(depth - 2);
      await expectRemovedSpecRowStyle(first);
      await expectRemovedSpecRowStyle(rows.nth(1));
      await expect(rows.nth(2)).not.toHaveClass(/spec-removal-handled/);
      await expect.poll(() => specRowHeights(rows)).toEqual(expectedHeights);
      await first.getByText('启用', { exact: true }).click();
      await expect(first.getByText('取消', { exact: true })).toBeVisible();
      await expect.poll(() => specRowHeights(rows)).toEqual(expectedHeights);
      await first.getByText('取消', { exact: true }).click();
      await expect(first.getByText('启用', { exact: true })).toBeVisible();
      await expect.poll(() => specRowHeights(rows)).toEqual(expectedHeights);

      await rows.last().getByText('删除', { exact: true }).click();
      await expect(rows).toHaveCount(initialCount - 2);
      await expect(table.getByRole('cell', { name: depth === 2 ? /^小号/ : /^乙/ })).toHaveCount(0);
      await expect(group).toHaveAttribute('rowspan', '2');
      await expect(table.locator('tr.spec-removal-handled')).toHaveCount(1);
    });
  }
  test('published same-name specification remains separate from retired SKUs after saving and reopening', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', undefined, false, false, true);
    const sizes = dialog.locator('.spec-group').filter({ hasText: '尺寸' });
    await sizes.getByRole('button', { name: '新增属性值', exact: true }).click();
    await sizes.getByPlaceholder('请输入尺寸', { exact: true }).last().fill('10003');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();

    const table = page.locator('.spec-table-block');
    const rows = table.locator('tbody tr').filter({ has: page.getByRole('cell', { name: '10003', exact: true }) });
    const expectOnlyNewRows = async () => {
      await expect(rows).toHaveCount(2);
      await expect(table.getByText('启用', { exact: true })).toHaveCount(0);
      await expect(table.getByText('91.25', { exact: true })).toHaveCount(0);
      await expect(table.locator('tbody tr')).toHaveCount(4);
    };
    await expectOnlyNewRows();
    for (const row of await rows.all()) {
      await row.getByPlaceholder('请输入价格', { exact: true }).fill('33');
      await row.locator('.quantity-editor input').fill('1');
    }
    const saving = page.waitForRequest((request) =>
      request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
    );
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants } = (await saving).postDataJSON();
    const newRows = variants.filter((row: { salesAttributes: Record<string, string> }) => row.salesAttributes.attribute_3 === '10003');
    expect(newRows).toHaveLength(2);
    for (const row of newRows) {
      expect(row.id).toBeUndefined();
      expect(row.reactivatedFromSkuId).toBeUndefined();
    }
    await expect(page.locator('.form-submit-bar')).toHaveCount(0);
    await page.getByText('编辑', { exact: true }).first().click();
    await expectOnlyNewRows();
  });

  test('recreating a retired first group leaves its deleted specifications hidden before and after save', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', undefined, false, false, false, true);
    const colors = dialog.locator('.spec-group').filter({ hasText: '颜色' });
    await colors.getByRole('button', { name: '新增属性值', exact: true }).click();
    await colors.getByPlaceholder('请输入颜色', { exact: true }).last().fill('黑色');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();

    const table = page.locator('.spec-table-block');
    const rows = table.locator('tbody tr');
    const expectFreshGroup = async () => {
      await expect(rows).toHaveCount(2);
      await expect(table.getByText('启用', { exact: true })).toHaveCount(0);
      await expect(table.getByRole('cell', { name: '黑色', exact: true })).toBeVisible();
    };
    await expectFreshGroup();
    await rows.last().getByPlaceholder('请输入价格', { exact: true }).fill('25');
    await rows.last().locator('.quantity-editor input').fill('1');
    const saving = page.waitForRequest((request) =>
      request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
    );
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants } = (await saving).postDataJSON();
    expect(variants).toHaveLength(2);
    expect(variants[0]).toMatchObject({ id: 951 });
    expect(variants[1]).toMatchObject({
      salesAttributes: { attribute_2: '黑色', attribute_3: '大号' },
      specGroupIds: { attribute_2: expect.stringMatching(/^draft:/), attribute_3: 'original-large' },
    });
    expect(variants[1].id).toBeUndefined();
    expect(variants[1].reactivatedFromSkuId).toBeUndefined();
    await expect(page.locator('.form-submit-bar')).toHaveCount(0);
    await page.getByText('编辑', { exact: true }).first().click();
    await expectFreshGroup();
  });


  test('deleted layered draft stays read-only and saves without required sales values', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', undefined, false, false, true);
    const sizes = dialog.locator('.spec-group').filter({ hasText: '尺寸' });
    await sizes.getByRole('button', { name: '新增属性值', exact: true }).click();
    await sizes.getByPlaceholder('请输入尺寸', { exact: true }).last().fill('10005');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();

    const table = page.locator('.spec-table-block');
    const drafts = table.locator('tbody tr').filter({
      has: page.getByRole('cell', { name: '10005', exact: true }),
    });
    await expect(drafts).toHaveCount(2);
    await drafts.first().getByText('删除', { exact: true }).click();
    await expect(drafts).toHaveCount(1);
    const deleted = table.locator('tr.spec-removal-handled').filter({ hasText: '10005' });
    await expect(deleted.getByText('已删除', { exact: true })).toBeVisible();
    await expect(deleted.locator('input')).toHaveCount(0);
    const placeholders = deleted.getByText('-', { exact: true });
    expect(await placeholders.count()).toBeGreaterThanOrEqual(2);
    await expect(deleted.getByText('启用', { exact: true })).toHaveCount(0);

    await drafts.first().getByPlaceholder('请输入价格', { exact: true }).fill('39');
    await drafts.first().locator('.quantity-editor input').fill('2');
    const saving = page.waitForRequest((request) =>
      request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
    );
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants, deletedSpecDrafts } = (await saving).postDataJSON();
    expect(variants.filter((row: { salesAttributes: Record<string, string> }) =>
      row.salesAttributes.attribute_3 === '10005')).toHaveLength(1);
    expect(deletedSpecDrafts).toEqual([expect.objectContaining({
      displayMode: 'layered',
      salesAttributes: expect.objectContaining({ attribute_3: '10005' }),
      stock: null,
      costPrice: null,
      dimensionKeys: ['attribute_2', 'attribute_3'],
      peerVariantIndexes: [variants.findIndex((row: { salesAttributes: Record<string, string> }) =>
        row.salesAttributes.attribute_3 === '10005')],
    })]);
    await expect(page.locator('.form-submit-bar')).toHaveCount(0);
  });

  test('deleted single draft disappears immediately and remains in the product save', async ({ page }) => {
    const dialog = await openEditor(page, 'single');
    await dialog.getByRole('button', { name: '新增规格项', exact: true }).last().click();
    await dialog.getByPlaceholder('请输入商品规格', { exact: true }).last().fill('未填写的规格');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();

    const table = page.locator('.spec-table-block');
    const draft = table.locator('tbody tr').filter({ hasText: '未填写的规格' });
    await draft.getByText('删除', { exact: true }).click();
    await expect(draft).toHaveCount(0);
    const saving = page.waitForRequest((request) =>
      request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
    );
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants, deletedSpecDrafts } = (await saving).postDataJSON();
    expect(variants).toHaveLength(2);
    expect(deletedSpecDrafts).toEqual([expect.objectContaining({
      variantLabel: '未填写的规格', displayMode: 'single', stock: null, costPrice: null, peerVariantIndexes: [],
    })]);
    await expect(page.locator('.form-submit-bar')).toHaveCount(0);
  });

  test('supplier spec image batches only uploaded second-layer values and keeps the other merged cells', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', 3);
    const table = page.locator('.spec-table-block');
    const cells = table.locator('.list-picture');
    const size = dialog.locator('.spec-group').nth(1);
    const confirm = () => dialog.getByRole('button', { name: '确认保存', exact: true }).click();
    const edit = async () => {
      await page.getByRole('button', { name: '编辑规格', exact: true }).click();
      await waitForOpenedDialog(dialog);
      await expect(size.getByRole('checkbox')).toBeChecked();
      await expect(size.locator('.picture img')).toHaveCount(0);
    };
    let id = 600;
    const path = 'src/pages/store-services/default-image.png';
    await page.route('**/api/admin/*-products/media**', (route) => {
      if (route.request().method() === 'DELETE') return route.fulfill({ json: { code: 0 } });
      id++;
      return route.fulfill({ json: { code: 0, data: {
        id, url: '/api/open/media/layer-' + id, mediaType: 'image', mimeType: 'image/png',
      } } });
    });
    await page.route('**/api/open/media/layer-*', (route) => route.fulfill({ path }));
    const upload = async (slot: Locator, expected: number) => {
      await slot.locator('input[type=file]').setInputFiles(path);
      await expect(slot.locator('img')).toHaveAttribute('src', '/api/open/media/layer-' + expected);
    };
    await waitForOpenedDialog(dialog);
    await size.getByText('添加图片').click();
    await expect(size.locator('.picture')).toHaveCount(2);
    await upload(size.locator('.picture').first(), 601);
    await confirm();
    // Two white/large SKUs, one white/small and one black/small SKU.
    await expect(cells).toHaveCount(3);
    await expect(table.locator('td:has(.spec-thumbnail)')).toHaveAttribute('rowspan', '2');
    await upload(cells.nth(1), 602);
    await upload(cells.nth(2), 603);
    await expect(cells.nth(1).locator('img')).toHaveAttribute('src', '/api/open/media/layer-602');
    await edit();
    await upload(size.locator('.picture').last(), 604);
    await confirm();
    await expect(cells.first().locator('img')).toHaveAttribute('src', '/api/open/media/layer-601');
    await expect(cells.locator('img[src$="layer-604"]')).toHaveCount(2);
    await edit();
    await size.getByText('添加图片').click();
    const warning = page.locator('.t-dialog').filter({ hasText: '是否移除本层规格图片？' });
    await warning.getByRole('button', { name: '取消', exact: true }).click();
    await expect(size.getByRole('checkbox')).toBeChecked();
    await size.getByText('添加图片').click();
    await warning.getByRole('button', { name: '确认移除', exact: true }).click();
    await expect(size.locator('.picture')).toHaveCount(0);
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(cells.locator('img[src$="layer-604"]')).toHaveCount(2);
    const saving = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('products/95/edit'));
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants, specDimensions } = (await saving).postDataJSON();
    expect(specDimensions[1].withImage).toBe(true);
    expect(variants).toHaveLength(4);
    for (const row of variants) {
      expect(row.specImage).toEqual({field:'attribute_3', mediaId:row.salesAttributes.attribute_3 === '大号' ? 601 : 604});
    }
  });

  test('supplier spec image on a repeated third-layer value belongs only to the selected SKU', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', 3);
    await waitForOpenedDialog(dialog);
    await dialog.locator('.spec-group').last().getByText('添加图片').click();
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
    const url = '/api/open/media/one-sku';
    await page.route('**/api/admin/*-products/media**', route =>
      route.fulfill({ json: { code: 0, data: { id: 503, url, mediaType: 'image', mimeType: 'image/png' } } }));
    await page.route('**' + url, route => route.fulfill({ path: 'src/pages/store-services/default-image.png' }));
    const table = page.locator('.spec-table-block');
    const row = table.locator('tbody tr').first();
    await row.locator('.list-picture input').setInputFiles('src/pages/store-services/default-image.png');
    await expect(row.locator('.spec-thumbnail img')).toHaveAttribute('src', url);
    await expect(table.locator('.spec-thumbnail')).toHaveCount(1);
    await row.getByText('删除', { exact: true }).click();
    await expect(row.locator('.spec-thumbnail img')).toHaveAttribute('src', url);
    await expect(row.locator('.list-picture input')).toHaveCount(0);
    await row.getByText('启用', { exact: true }).click();
    await expect(row.locator('.spec-thumbnail img')).toHaveAttribute('src', url);
    await row.getByText('取消', { exact: true }).click();
    const saving = page.waitForRequest(req => req.method() === 'PUT' && req.url().endsWith('products/95/edit'));
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const body = (await saving).postDataJSON();
    expect(body.removedSpecImages).toEqual({ '951': { field: 'attribute_4', mediaId: 503 } });
    for (const item of body.variants) expect(item.specImage).toBeUndefined();
  });

  test('supplier spec image input remains visible on a removed value and unlocks on reactivation', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', undefined, false, true);
    await waitForOpenedDialog(dialog);
    await dialog.locator('.spec-group').last().getByText('添加图片').click();
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
    const row = page.locator('.spec-table-block tbody tr').first();
    const upload = row.locator('.list-picture button');
    await expect(upload).toBeEnabled();
    await row.getByText('删除', { exact: true }).click();
    await expect(upload).toBeDisabled();
    await row.getByText('启用', { exact: true }).click();
    await expect(upload).toBeEnabled();
  });

  test('published archived layered specification reactivates in place with locked dimensions', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 900 });
    const dialog = await openEditor(page, 'layered', undefined, true);
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    const table = page.locator('.spec-table-block .t-table');
    const rows = table.locator('tbody tr');
    const original = rows.first();
    await expect(original).toHaveClass(/spec-removal-handled/);
    await expect(original.getByRole('cell', { name: '大号 已删除', exact: true }).locator('.t-tag')).toHaveClass(/t-tag--danger/);
    await expectOperationColumnFits(table);
    await original.evaluate((element) => element.setAttribute('data-test-original-row', 'yes'));
    const measureDimensions = () => table.locator('thead th').evaluateAll((headers) =>
      headers.slice(0, 2).map((header) => Math.round(header.getBoundingClientRect().width)),
    );
    await table.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const dimensionWidths = await measureDimensions();
    const siblingDelete = rows.nth(1).getByText('删除', { exact: true });
    await original.getByText('启用', { exact: true }).click();
    const cancel = original.getByRole('button', { name: '取消', exact: true });
    await expectSpecCancelStyle(cancel, siblingDelete);
    await expectOperationColumnFits(table);
    await expect(original.getByText('删除', { exact: true })).toHaveCount(0);
    await expect.poll(async () => (await measureDimensions()).every((width, index) => width + 1 >= dimensionWidths[index])).toBe(true);
    await expect.poll(() => table.locator('.t-table__content').evaluate((container) => container.scrollWidth > container.clientWidth)).toBe(true);
    await cancel.click();
    await expect(original).toHaveClass(/spec-removal-handled/);
    await expect(original).toHaveAttribute('data-test-original-row', 'yes');
    await original.getByText('启用', { exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(original).toHaveAttribute('data-test-original-row', 'yes');
    await expect(original.getByRole('cell', { name: '白色', exact: true })).toBeVisible();
    await expect(original.getByRole('cell', { name: '大号', exact: true })).toBeVisible();
    await expect(original.getByPlaceholder('请输入价格', { exact: true })).toHaveValue('10.00');
    await page.getByRole('button', { name: '编辑规格', exact: true }).click();
    const color = dialog.getByPlaceholder('请输入颜色', { exact: true }).first();
    const size = dialog.getByPlaceholder('请输入尺寸', { exact: true }).first();
    await expect(color).toHaveValue('白色');
    await expect(color).toBeDisabled();
    await expect(size).toHaveValue('大号');
    await expect(size).toBeDisabled();
  });

  test('deleting a saved attribute value preserves sparse specifications and stages every affected SKU', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', 3);
    const sizes = dialog.locator('.spec-group').filter({ hasText: '尺寸' });
    const remove = sizes.getByRole('button', { name: '删除属性值', exact: true });
    const sizeValues = sizes.getByPlaceholder('请输入尺寸', { exact: true });
    const edit = page.getByRole('button', { name: '编辑规格', exact: true });
    const table = page.locator('.spec-table-block');
    const activeRows = table.getByText('删除', { exact: true });
    await expect(sizeValues.first()).toHaveValue('大号');
    await expect(sizeValues.first()).toBeDisabled();
    await remove.first().click();
    await expect(sizeValues).toHaveCount(1);
    await dialog.getByRole('button', { name: '重置', exact: true }).click();
    await expect(sizeValues).toHaveCount(2);
    await remove.first().click();
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await expect(activeRows).toHaveCount(4);
    await expect(table.getByText('启用', { exact: true })).toHaveCount(0);

    await edit.click();
    await remove.first().click();
    await remove.first().click();
    await expect(page.getByText('至少保留一个规格', { exact: true })).toBeVisible();
    await expect(sizeValues.first()).toHaveValue('小号');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
    await expect(activeRows).toHaveCount(2);
    await expect(table.getByText('启用', { exact: true })).toHaveCount(2);
    const saving = page.waitForRequest((request) =>
      request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
    );
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants, totalStock, specDimensions, deletedSpecDrafts } = (await saving).postDataJSON();
    expect(variants).toHaveLength(2);
    expect(variants).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 953, stock: 2, costPrice: 10 }),
      expect.objectContaining({ id: 954, stock: 2, costPrice: 10 }),
    ]));
    expect(totalStock).toBe(4);
    expect(specDimensions).toContainEqual(expect.objectContaining({ key: 'attribute_3', values: ['小号'] }));
    expect(deletedSpecDrafts).toBeUndefined();
  });

  test('deleting and adding attribute values only creates combinations for the new value', async ({ page }) => {
    const dialog = await openEditor(page, 'layered', 2);
    const sizes = dialog.locator('.spec-group').filter({ hasText: '尺寸' });
    const sizeValues = sizes.getByPlaceholder('请输入尺寸', { exact: true });
    await expect(sizeValues.first()).toHaveValue('大号');
    await sizes.getByRole('button', { name: '删除属性值', exact: true }).first().click();
    await sizes.getByRole('button', { name: '新增属性值', exact: true }).click();
    await sizeValues.last().fill('新增尺寸');
    await dialog.getByRole('button', { name: '确认保存', exact: true }).click();

    const table = page.locator('.spec-table-block');
    await expect(table.getByText('删除', { exact: true })).toHaveCount(5);
    const newRows = table.locator('tbody tr').filter({ has: page.getByRole('cell', { name: '新增尺寸', exact: true }) });
    await expect(newRows).toHaveCount(2);
    for (const row of await newRows.all()) {
      await row.getByPlaceholder('请输入价格', { exact: true }).fill('15');
      await row.locator('.quantity-editor input').fill('1');
    }
    const saving = page.waitForRequest((request) =>
      request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
    );
    await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
    const { variants } = (await saving).postDataJSON();
    const stored = variants.filter((row: { id?: number }) => row.id != null);
    expect(stored.map((row: { id: number }) => row.id).sort()).toEqual([952, 953, 954]);
    const added = variants.filter((row: { id?: number }) => row.id == null);
    expect(added).toHaveLength(2);
    expect(added.every((row: { salesAttributes: Record<string, string> }) => row.salesAttributes.attribute_3 === '新增尺寸')).toBe(true);
  });

  for (const mode of ['single', 'layered'] as const) {
    test(`published ${mode} specification deletion keeps table and column widths stable`, async ({ page }) => {
      await page.setViewportSize({ width: 1694, height: 900 });
      const dialog = await openEditor(page, mode);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      await expectOperationColumnFits(table);

      const widths = await table.getByText('删除', { exact: true }).first().evaluate(async (button) => {
        const grid = button.closest('.t-table')!;
        const measure = () => [grid, ...grid.querySelectorAll('thead th')]
          .map((element) => Math.round(element.getBoundingClientRect().width));
        const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        await nextFrame();
        await nextFrame();
        const before = measure();
        (button as HTMLElement).click();
        const after: number[][] = [];
        for (let frame = 0; frame < 5; frame++) {
          await nextFrame();
          after.push(measure());
        }
        return { before, after };
      });

      await expect(table.locator('tr.supplier-removed')).toHaveCount(0);
      expect(widths.after).toEqual(Array.from({ length: 5 }, () => widths.before));
      await table.getByText('删除', { exact: true }).click();
      await expect(page.getByText('至少保留一个规格', { exact: true })).toBeVisible();
      await expect(table.locator('tbody tr')).toHaveCount(1);
      await expect(table.getByText('启用', { exact: true })).toHaveCount(0);
    });

    test(`published ${mode} specification fields can be edited directly under the existing SKU`, async ({ page }) => {
      const dialog = await openEditor(page, mode);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const rows = page.locator('.spec-table-block tbody tr');
      const original = rows.first();
      const cost = original.getByPlaceholder('请输入价格', { exact: true });
      await expect(original.getByText('编辑', { exact: true })).toHaveCount(0);
      await expect(original.getByText('删除', { exact: true })).toBeVisible();
      await expect(original.getByPlaceholder('请输入商品规格', { exact: true })).toHaveCount(0);
      await expect(cost).toHaveValue('10.00');
      await cost.fill('23');
      await original.locator('.quantity-editor input').fill('4');
      await original.getByPlaceholder('请输入说明', { exact: true }).fill('更新说明');
      await expect(rows).toHaveCount(2);
      const saving = page.waitForRequest((request) =>
        request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname));
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const { variants } = (await saving).postDataJSON();
      expect(variants.map((row: { id: number }) => row.id)).toEqual([951, 952]);
      expect(variants[0]).toEqual(expect.objectContaining({
        costPrice: 23, stock: 4, salesAttributes: expect.objectContaining({ attribute_4: '更新说明' }),
      }));
      expect(variants[0].reactivatedFromSkuId).toBeUndefined();
    });

    test(`published ${mode} stages deletion in the existing specification table`, async ({ page }) => {
      const dialog = await openEditor(page, mode, undefined, false, mode === 'layered');
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      const rows = table.locator('tbody tr');
      const original = rows.first();
      const [height] = await specRowHeights(rows);
      const expectedHeights = Array(mode === 'single' ? 2 : 3).fill(height);
      expect(await specRowHeights(rows)).toEqual(expectedHeights);
      await original.evaluate((element) => element.setAttribute('data-test-original-row', 'yes'));
      await original.getByText('删除', { exact: true }).click();
      if (mode === 'single') {
        await expect(rows).toHaveCount(1);
        await expect(table.getByText('启用', { exact: true })).toHaveCount(0);
        const saving = page.waitForRequest((request) =>
          request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname));
        await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
        const { variants } = (await saving).postDataJSON();
        expect(variants.map((row: { id: number }) => row.id)).toEqual([952]);
        return;
      }
      await expect(original).toHaveClass(/spec-removal-handled/);
      await expect.poll(() => specRowHeights(rows)).toEqual(expectedHeights);
      await expect(original).toContainText('10.00');
      await original.getByText('启用', { exact: true }).click();
      await expect(rows).toHaveCount(3);
      await expect(original).toHaveAttribute('data-test-original-row', 'yes');
      await expect(original).not.toHaveClass(/spec-removal-handled/);
      await expect.poll(() => specRowHeights(rows)).toEqual(expectedHeights);
      const cost = original.getByPlaceholder('请输入价格', { exact: true });
      const stock = original.locator('.quantity-editor input');
      const note = original.getByPlaceholder('请输入说明', { exact: true });
      await expect(cost).toHaveValue('10.00');
      await expect(stock).toHaveValue('2');
      await expect(note).toHaveValue('原规格说明');
      await cost.fill('31');
      await original.getByText('取消', { exact: true }).click();
      await expect(original).toHaveClass(/spec-removal-handled/);
      await expect.poll(() => specRowHeights(rows)).toEqual(expectedHeights);
      await expect(original).toContainText('10.00');
      await original.getByText('启用', { exact: true }).click();
      await expect(cost).toHaveValue('10.00');
      await expect(original.getByRole('cell', { name: '白色', exact: true })).toBeVisible();
      await expect(original.getByRole('cell', { name: '大号', exact: true })).toBeVisible();
      await expect(original.getByPlaceholder('请输入颜色', { exact: true })).toHaveCount(0);
      await expect(original.getByPlaceholder('请输入尺寸', { exact: true })).toHaveCount(0);
      await note.fill('恢复说明');
      await cost.fill('23');
      await stock.fill('4');
      const request = page.waitForRequest((candidate) =>
        candidate.method() === 'PUT' && /products\/95\/edit$/.test(new URL(candidate.url()).pathname));
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const payload = (await request).postDataJSON();
      expect(payload.variants).toHaveLength(3);
      expect(payload.variants.find((row: { reactivatedFromSkuId?: number }) => row.reactivatedFromSkuId === 951))
        .toEqual(expect.objectContaining({
          reactivatedFromSkuId: 951,
          costPrice: 23,
          stock: 4,
          variantLabel: '白色 / 大号',
          salesAttributes: { attribute_2: '白色', attribute_3: '大号', attribute_4: '恢复说明' },
        }));
      expect(payload.variants.some((row: { id?: number }) => row.id === 951)).toBe(false);
    });

    test(`published ${mode} specifications keep their identity during add, delete and batch fill`, async ({ page }) => {
      const dialog = await openEditor(page, mode);
      const table = page.locator('.spec-table-block');
      const drawer = page.locator('.t-drawer--open');
      const edit = page.getByRole('button', { name: '编辑规格', exact: true });
      const batch = page.getByRole('button', { name: '批量填写', exact: true });
      const explanationInput = '请输入说明';

      const modeControls = dialog.getByRole('radio');
      await expect(modeControls).toHaveCount(2);
      for (const control of await modeControls.all()) await expect(control).toBeDisabled();
      const savedValue = dialog.getByPlaceholder(mode === 'single' ? '请输入商品规格' : '请输入颜色').first();
      await expect(savedValue).toHaveValue(mode === 'single' ? '标准款' : '白色');
      await expect(savedValue).toBeDisabled();
      const savedDeletes = dialog.getByRole('button', { name: mode === 'single' ? '删除规格项' : '删除属性值' });
      for (const remove of await savedDeletes.all()) {
        if (mode === 'single') await expect(remove).toBeDisabled();
        else await expect(remove).toBeEnabled();
      }
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const noteInputs = table.getByPlaceholder(explanationInput, { exact: true });
      await expect(noteInputs).toHaveCount(2);
      await expect(noteInputs.first()).toHaveValue('原规格说明');
      await expect(noteInputs.last()).toHaveValue('原规格说明');
      const costInputs = table.getByPlaceholder('请输入价格', { exact: true });
      const stockInputs = table.locator('.quantity-editor input');
      await expect(costInputs).toHaveCount(2);
      await expect(stockInputs).toHaveCount(2);
      const unselectedCost = await costInputs.last().inputValue();
      const unselectedStock = await stockInputs.last().inputValue();

      await batch.click();
      await drawer.getByText(mode === 'single' ? '标准款' : '白色', { exact: true }).click();
      await expect(drawer.getByText('当前将批量填充 1 条规格')).toBeVisible();
      await drawer.getByPlaceholder(explanationInput, { exact: true }).fill('已选规格说明');
      await drawer.getByPlaceholder('请输入价格', { exact: true }).fill('31');
      await drawer.getByPlaceholder('请输入数量', { exact: true }).fill('3');
      await drawer.getByRole('button', { name: '确认保存', exact: true }).click();
      await expect(noteInputs.first()).toHaveValue('已选规格说明');
      await expect(costInputs.first()).toHaveValue('31.00');
      await expect(stockInputs.first()).toHaveValue('3');
      await expect(noteInputs.last()).toHaveValue('原规格说明');
      await expect(costInputs.last()).toHaveValue(unselectedCost);
      await expect(stockInputs.last()).toHaveValue(unselectedStock);

      await edit.click();
      if (mode === 'single') {
        await dialog.getByRole('button', { name: '新增规格项', exact: true }).last().click();
        await dialog.getByPlaceholder('请输入商品规格', { exact: true }).last().fill('新规格');
        const removeDraft = dialog.getByRole('button', { name: '删除规格项', exact: true }).last();
        await expect(removeDraft).toBeEnabled();
        await removeDraft.click();
        await dialog.getByRole('button', { name: '新增规格项', exact: true }).last().click();
        await dialog.getByPlaceholder('请输入商品规格', { exact: true }).last().fill('新规格');
      } else {
        const color = dialog.locator('.spec-group').filter({ hasText: '颜色' });
        for (const group of await dialog.locator('.spec-attr-tag').all()) await expect(group).toBeDisabled();
        await expect(color.locator('.spec-group-head')).toHaveAttribute('draggable', 'true');
        await color.getByRole('button', { name: '新增属性值', exact: true }).click();
        await color.getByPlaceholder('请输入颜色', { exact: true }).last().fill('蓝色');
      }
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      const originalName = mode === 'single' ? '加长款' : '小号';
      const candidates = table.locator('tbody tr').filter({ hasText: originalName });
      const originalIndex = await candidates.evaluateAll((rows, placeholder) => rows.findIndex((row) =>
        Array.from(row.querySelectorAll('input')).some((input) => input.placeholder === placeholder && input.value === '原规格说明'),
      ), explanationInput);
      expect(originalIndex).toBeGreaterThanOrEqual(0);
      await candidates.nth(originalIndex).getByText('删除', { exact: true }).click();
      if (mode === 'single') await expect(candidates).toHaveCount(0);
      else {
        const removed = candidates.filter({ hasText: '原规格说明' });
        await expect(removed).toHaveClass(/supplier-removed/);
        await expect(removed.locator('input')).toHaveCount(0);
      }

      await batch.click();
      await drawer.getByPlaceholder(explanationInput, { exact: true }).fill('新规格说明');
      await drawer.getByPlaceholder('请输入价格', { exact: true }).fill('35');
      await drawer.getByPlaceholder('请输入数量', { exact: true }).fill('4');
      await drawer.getByRole('button', { name: '确认保存', exact: true }).click();
      await expect(table.getByText('原规格说明', { exact: true })).toHaveCount(mode === 'single' ? 0 : 1);

      const saved = page.waitForRequest((request) =>
        request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
      );
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const variants = (await saved).postDataJSON().variants;
      if (mode === 'layered') {
        expect(variants).toEqual(expect.arrayContaining([expect.objectContaining({
          salesAttributes: expect.objectContaining({ attribute_2: '黑色', attribute_3: '大号' }),
          removalPeerSkuIds: [952],
        })]));
      }
      expect(variants.filter((row: { id?: number }) => row.id != null)).toEqual([
        expect.objectContaining({
          id: 951,
          variantLabel: '标准款',
          displayMode: mode,
          salesAttributes: {
            ...(mode === 'layered' ? { attribute_2: '白色', attribute_3: '大号' } : {}),
            attribute_4: '新规格说明',
          },
          costPrice: 35,
          stock: 4,
        }),
      ]);
      expect(variants.filter((row: { id?: number }) => row.id == null)).toEqual(
        Array.from({ length: mode === 'layered' ? 4 : 1 }, () => expect.objectContaining({
          salesAttributes: expect.objectContaining({ attribute_4: '新规格说明' }),
          costPrice: 35,
          stock: 4,
        })),
      );
    });
  }
}
