import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectRemovedSpecRowStyle } from './price-table-feedback';

type SpecMode = 'single' | 'layered';

export function registerPublishedSpecEditTests(openEditor: (page: Page, mode: SpecMode, groupedDepth?: 2 | 3) => Promise<Locator>) {
  for (const depth of [2, 3] as const) {
    test(`published ${depth}-layer specification colors include merged cells`, async ({ page }) => {
      const dialog = await openEditor(page, 'layered', depth);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      const rows = table.locator('tbody tr');
      await expect(rows).toHaveCount(4);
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
      await expect(rows).toHaveCount(4);
    });
  }
  for (const mode of ['single', 'layered'] as const) {
    test(`published ${mode} specification deletion keeps table and column widths stable`, async ({ page }) => {
      await page.setViewportSize({ width: 1694, height: 900 });
      const dialog = await openEditor(page, mode);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');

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

      await expect(table.locator('tr.supplier-removed')).toHaveCount(1);
      expect(widths.after).toEqual(Array.from({ length: 5 }, () => widths.before));
      await expectRemovedSpecRowStyle(table.locator('tr.spec-removal-handled'));
      await table.getByText('删除', { exact: true }).click();
      await expect(page.getByText('至少保留一个规格', { exact: true })).toBeVisible();
      await expect(table.locator('tr.spec-removal-handled')).toHaveCount(1);
      await expect(table.getByText('删除', { exact: true })).toHaveCount(1);
      await expect(table.getByText('重新启用', { exact: true })).toHaveCount(1);
    });

    test(`published ${mode} can reactivate a staged removal with editable values`, async ({ page }) => {
      const dialog = await openEditor(page, mode);
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      const table = page.locator('.spec-table-block .t-table');
      await table.getByText('删除', { exact: true }).last().click();
      const deleted = table.locator('tr.spec-removal-handled');
      await expect(deleted).toContainText('20.00');
      await deleted.getByText('重新启用', { exact: true }).click();
      await expect(deleted).toHaveCount(0);
      const cost = table.getByPlaceholder('请输入价格', { exact: true });
      const stock = table.locator('.quantity-editor input');
      const attribute = table.getByPlaceholder(mode === 'single' ? '请输入商品规格' : '请输入颜色', { exact: true });
      await expect(cost).toHaveValue('20.00');
      await expect(stock).toHaveValue('3');
      await expect(attribute).toHaveValue(mode === 'single' ? '加长款' : '黑色');
      await attribute.fill('恢复值');
      await cost.fill('23');
      await stock.fill('4');
      const request = page.waitForRequest((candidate) =>
        candidate.method() === 'PUT' && /products\/95\/edit$/.test(new URL(candidate.url()).pathname));
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const payload = (await request).postDataJSON();
      expect(payload.variants).toHaveLength(2);
      expect(payload.variants.find((row: { reactivatedFromSkuId?: number }) => row.reactivatedFromSkuId === 952))
        .toEqual(expect.objectContaining({
          reactivatedFromSkuId: 952,
          costPrice: 23,
          stock: 4,
          variantLabel: mode === 'single' ? '恢复值' : '恢复值 / 小号',
        }));
      expect(payload.variants.some((row: { id?: number }) => row.id === 952)).toBe(false);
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
      for (const remove of await savedDeletes.all()) await expect(remove).toBeDisabled();
      await dialog.getByRole('button', { name: '取消', exact: true }).click();
      await expect(table.getByText('原规格说明', { exact: true })).toHaveCount(2);
      await expect(table.getByPlaceholder(explanationInput, { exact: true })).toHaveCount(0);
      await expect(table.getByPlaceholder('请输入价格', { exact: true })).toHaveCount(0);
      await expect(table.locator('.quantity-editor input')).toHaveCount(0);
      await expect(batch).toBeDisabled();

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
        await expect(color.locator('.spec-group-title').locator('..')).toHaveAttribute('draggable', 'false');
        await color.getByRole('button', { name: '新增属性值', exact: true }).click();
        await color.getByPlaceholder('请输入颜色', { exact: true }).last().fill('蓝色');
      }
      await dialog.getByRole('button', { name: '确认保存', exact: true }).click();
      const removed = table.locator('tbody tr')
        .filter({ hasText: '原规格说明' })
        .filter({ hasText: mode === 'single' ? '加长款' : '小号' });
      await removed.getByText('删除', { exact: true }).click();
      await expect(removed).toHaveClass(/supplier-removed/);
      await expect(removed.locator('input')).toHaveCount(0);

      await batch.click();
      await expect(drawer.getByText('首次上架后仅填充新增规格', { exact: false })).toBeVisible();
      await drawer.getByPlaceholder(explanationInput, { exact: true }).fill('新规格说明');
      await drawer.getByPlaceholder('请输入价格', { exact: true }).fill('35');
      await drawer.getByPlaceholder('请输入数量', { exact: true }).fill('4');
      await drawer.getByRole('button', { name: '确认保存', exact: true }).click();
      await expect(table.getByText('原规格说明', { exact: true })).toHaveCount(2);

      const saved = page.waitForRequest((request) =>
        request.method() === 'PUT' && /products\/95\/edit$/.test(new URL(request.url()).pathname),
      );
      await page.locator('.form-submit-bar').getByRole('button', { name: '确认保存', exact: true }).click();
      const variants = (await saved).postDataJSON().variants;
      expect(variants.filter((row: { id?: number }) => row.id != null)).toEqual([
        expect.objectContaining({
          id: 951,
          variantLabel: '标准款',
          displayMode: mode,
          salesAttributes: {
            ...(mode === 'layered' ? { attribute_2: '白色', attribute_3: '大号' } : {}),
            attribute_4: '原规格说明',
          },
          costPrice: 10,
          stock: 2,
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
