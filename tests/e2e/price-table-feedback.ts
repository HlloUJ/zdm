import { expect, type Locator } from '@playwright/test';

export async function expectLogColumnsFillEvenly(log: Locator) {
  await expect.poll(() => log.evaluate((root) => {
    const viewport = root.querySelector('.t-table__content')!;
    const table = viewport.querySelector('table')!;
    const headings = Array.from(table.tHead?.rows[0].cells ?? []);
    const columns = Array.from(table.querySelectorAll<HTMLElement>('colgroup > col'));
    const normalWidths = headings.map((cell) => cell.offsetWidth);
    const fillsViewport = Math.abs(table.offsetWidth - viewport.clientWidth) <= 2;
    const style = table.style.cssText;
    const columnWidths = columns.map((column) => column.style.width);
    try {
      table.style.width = 'max-content';
      table.style.tableLayout = 'auto';
      columns.forEach((column) => (column.style.width = ''));
      const shares = headings.map((cell, index) => normalWidths[index] - cell.offsetWidth);
      return fillsViewport && shares.length > 0 && Math.min(...shares) > 0
        && Math.max(...shares) - Math.min(...shares) <= 2;
    } finally {
      table.style.cssText = style;
      columns.forEach((column, index) => (column.style.width = columnWidths[index]));
    }
  })).toBe(true);
}

export async function expectOversellColumnFits(table: Locator) {
  const header = table.getByRole('columnheader', { name: '允许超卖', exact: true });
  await expect.poll(() => header.evaluate((th) => {
    const toggle = th.closest('table')!.querySelector<HTMLElement>('tbody [role="switch"]')!;
    const withInsets = (cell: Element, width: number) => {
      const style = getComputedStyle(cell);
      return width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    };
    const title = document.createRange();
    title.selectNodeContents(document.createTreeWalker(th, NodeFilter.SHOW_TEXT).nextNode()!);
    const expected = Math.max(
      withInsets(th, title.getBoundingClientRect().width),
      withInsets(toggle.closest('td')!, toggle.getBoundingClientRect().width),
    );
    return Math.abs(th.getBoundingClientRect().width - expected);
  })).toBeLessThanOrEqual(2);
}

export async function expectSupplySpecTableWidths(table: Locator) {
  const page = table.page();
  const originalViewport = page.viewportSize()!;
  await page.setViewportSize({ width: 900, height: 1000 });
  await expect
    .poll(() =>
      table.locator('.t-table__content').evaluate((content) => {
        const right = content.getBoundingClientRect().right;
        const grid = content.querySelector('table')!;
        const lastHeader = grid.querySelector('thead th:last-child')!;
        const lastCell = grid.querySelector('tbody tr:first-child td:last-child')!;
        return {
          scrollable: content.scrollWidth > content.clientWidth,
          headerVisible: Math.abs(right - lastHeader.getBoundingClientRect().right) <= 2,
          rowVisible: Math.abs(right - lastCell.getBoundingClientRect().right) <= 2,
        };
      }),
    )
    .toEqual({ scrollable: true, headerVisible: true, rowVisible: true });
  await expectSpecTableFillsContainer(table);
  // In the narrow view no spare space is distributed. Measure the same long SKU with this runner's fonts.
  const intrinsic = await table.locator('.t-table__content > table').evaluate((grid) => grid.getBoundingClientRect().width);
  await table.locator('.t-table__content').evaluate((content) => {
    content.scrollLeft = content.scrollWidth;
  });
  await expect(table.getByRole('columnheader', { name: '操作', exact: true })).toBeVisible();

  const desktop = 1689;
  await page.setViewportSize({ width: desktop, height: 1000 });
  await expectSpecTableFillsContainer(table);
  await expectOversellColumnFits(table);
  const available = await table.locator('.t-table__content').evaluate((content) => content.clientWidth);
  const switchWidth = await table.getByRole('columnheader', { name: '允许超卖' })
    .evaluate((th) => Math.round(th.getBoundingClientRect().width));
  const overflow = Math.max(0, intrinsic - available);
  expect(intrinsic - switchWidth).toBeLessThanOrEqual(available);
  const tableEdges = () =>
    table.evaluate((element) => {
      const content = element.querySelector('.t-table__content')!;
      const grid = content.querySelector('table')!;
      const lastHeader = grid.querySelector('thead th:last-child')!;
      const lastCell = grid.querySelector('tbody tr:first-child td:last-child')!;
      const right = grid.getBoundingClientRect().right;
      return {
        headerGap: Math.abs(right - lastHeader.getBoundingClientRect().right),
        rowGap: Math.abs(right - lastCell.getBoundingClientRect().right),
        overflowing: content.scrollWidth > content.clientWidth + 1,
      };
    });
  await expect.poll(tableEdges).toEqual({ headerGap: overflow, rowGap: overflow, overflowing: overflow > 1 });

  // Reproduce the eight-pixel shortfall from CI even on systems with narrower glyphs.
  await page.setViewportSize({ width: desktop + intrinsic - available - 8, height: 1000 });
  await expect.poll(tableEdges).toEqual({ headerGap: 8, rowGap: 8, overflowing: true });

  // Preserve the original no-scroll budget for all pre-existing columns plus exactly one measured switch column.
  await page.setViewportSize({ width: desktop + switchWidth, height: 1000 });
  await expect.poll(tableEdges).toEqual({ headerGap: 0, rowGap: 0, overflowing: false });
  await page.setViewportSize(originalViewport);
}

export async function expectReadonlySpecPicture(table: Locator, label: string) {
  const thumbnail = table.locator('.spec-thumbnail').first();
  await expect(thumbnail).toBeVisible();
  await expect.poll(() => thumbnail.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(table.locator('.list-picture, input[type=file]')).toHaveCount(0);
  const text = thumbnail.locator('..').locator('.readonly-spec-value');
  await expect(text).toHaveText(label);
  await expectSpecTableTextFits(text);
  await expect.poll(() => thumbnail.evaluate(button => {
    const image = button.getBoundingClientRect();
    const value = button.nextElementSibling!.getBoundingClientRect();
    const cell = button.closest('td')!.getBoundingClientRect();
    return image.left >= cell.left && image.right < value.left &&
      Math.abs(image.top + image.height / 2 - value.top - value.height / 2) < 1;
  })).toBe(true);
}

export async function expectSpecTableTextFits(text: Locator) {
  await expect.poll(() => text.evaluate((element) => {
    const cell = element.closest('th, td')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = [...new Set(Array.from(range.getClientRects(), (rect) => rect.top))];
    const bounds = range.getBoundingClientRect();
    return lines.length === 1 && bounds.left >= cell.left - 1 && bounds.right <= cell.right + 1;
  })).toBe(true);
}

export async function expectRemovedSpecRowStyle(row: Locator) {
  for (const cell of await row.locator('td:not(.spec-mixed-shared-cell)').all()) {
    await expect(cell).toHaveCSS('background-color', 'rgb(243, 243, 243)');
    await expect(cell).toHaveCSS('color', 'rgba(0, 0, 0, 0.6)');
  }
  expect(await row.evaluate((element) => getComputedStyle(element, '::after').content)).toBe('none');
}

export async function expectPendingSpecRemovalStyle(row: Locator, activeRow: Locator) {
  const background = await activeRow.locator('td').first().evaluate((cell) => getComputedStyle(cell).backgroundColor);
  for (const cell of await row.locator('td:not(.spec-mixed-shared-cell)').all()) {
    await expect(cell).toHaveCSS('background-color', background);
    await expect.poll(() => cell.evaluate((element) => {
      const style = getComputedStyle(element);
      // Compare with the theme's error token in the same cell cascade.
      const probe = document.createElement('span');
      probe.style.color = 'var(--td-error-color)';
      element.append(probe);
      const error = getComputedStyle(probe).color;
      probe.remove();
      return style.color === error;
    })).toBe(true);
  }
}

export async function expectSpecTableFitsContent(table: Locator) {
  await expect.poll(() => table.evaluate((root) => {
    const block = root.closest('.spec-table-block')!;
    const viewport = root.querySelector('.t-table__content')!;
    const grid = viewport.querySelector('table')!;
    const pair = grid.querySelector('.price-pair.with-source')!;
    const cell = pair.closest('td')!;
    const style = getComputedStyle(cell);
    const insets = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
    const standardPadding = parseFloat(style.getPropertyValue('--td-comp-paddingLR-l'));
    const standardCellPadding = [...grid.querySelectorAll('th, td')].every((element) => {
      const { paddingLeft, paddingRight } = getComputedStyle(element);
      return parseFloat(paddingLeft) === standardPadding && parseFloat(paddingRight) === standardPadding;
    });
    return {
      compact: root.getBoundingClientRect().width < block.getBoundingClientRect().width - 1,
      borderFitsTable: Math.abs(viewport.clientWidth - grid.getBoundingClientRect().width) <= 1,
      priceFitsControls: Math.abs(cell.getBoundingClientRect().width - pair.getBoundingClientRect().width - insets) <= 1,
      standardCellPadding,
    };
  })).toEqual({ compact: true, borderFitsTable: true, priceFitsControls: true, standardCellPadding: true });
}

/** Compare coordinates inside the real table so validation's page scrolling cannot mask cell movement. */
export async function priceTableGeometry(table: Locator) {
  return table.locator('tbody tr').evaluateAll((rows) =>
    rows.map((row) => {
      const bounds = row.getBoundingClientRect();
      return {
        height: bounds.height,
        cells: [...row.querySelectorAll('td')].map((cell) => {
          const rect = cell.getBoundingClientRect();
          return { left: rect.left - bounds.left, width: rect.width };
        }),
        controls: [...row.querySelectorAll('.t-input, button')].map((control) => {
          const rect = control.getBoundingClientRect();
          return { left: rect.left - bounds.left, top: rect.top - bounds.top, width: rect.width, height: rect.height };
        }),
      };
    }),
  );
}

export async function expectPriceTableStable(table: Locator, before: Awaited<ReturnType<typeof priceTableGeometry>>) {
  expect(await priceTableGeometry(table)).toEqual(before);
  const tips = table.locator('.t-input__tips');
  for (const tip of await tips.all()) {
    const layout = await tip.evaluate((element) => {
      const message = element.getBoundingClientRect();
      const input = element.closest('.t-input__wrap, .t-select-input')!.querySelector('.t-input')!;
      const control = input.getBoundingClientRect();
      const row = element.closest('tr')!.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        belowInput: message.top >= control.bottom - 1,
        insideRow: message.bottom <= row.bottom + 1 && message.left >= row.left - 1 && message.right <= row.right + 1,
        unclipped:
          element.scrollHeight <= element.clientHeight && style.display !== 'none' && style.visibility === 'visible',
        color: style.color,
      };
    });
    expect(layout.belowInput).toBe(true);
    expect(layout.insideRow).toBe(true);
    expect(layout.unclipped).toBe(true);
    await expect
      .poll(() =>
        tip.evaluate(
          (element) =>
            getComputedStyle(element.closest('.t-input__wrap, .t-select-input')!.querySelector('.t-input')!)
              .borderTopColor,
        ),
      )
      .toBe(layout.color);
  }
}

/** Check real column edges, including a fixed action column at the scrolled right edge. */
export async function expectSpecTableFillsContainer(table: Locator) {
  await expect
    .poll(() =>
      table.evaluate(async (element) => {
        // ResizeObserver measures columns through nextTick + requestAnimationFrame.
        // A filled table can still be an intermediate layout, so require actual
        // geometry to remain equal across rendering frames before taking a baseline.
        const geometry = () =>
          JSON.stringify(
            [element, ...element.querySelectorAll('table, th, td')].map((node) => {
              const { x, y, width, height } = node.getBoundingClientRect();
              return { x, y, width, height };
            }),
          );
        let previous = geometry();
        for (let frame = 0; frame < 3; frame += 1) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const current = geometry();
          if (current !== previous) return false;
          previous = current;
        }
        const content = element.querySelector('.t-table__content')!;
        content.scrollLeft = content.scrollWidth;
        const grid = content.querySelector('table')!;
        const header = grid.querySelector('thead th:last-child')!;
        const cell = grid.querySelector('tbody tr:first-child td:last-child')!;
        const bounds = grid.getBoundingClientRect();
        if (!header || !cell) return false;
        return (
          bounds.width >= content.clientWidth - 2 &&
          Math.abs(bounds.right - header.getBoundingClientRect().right) <= 2 &&
          Math.abs(bounds.right - cell.getBoundingClientRect().right) <= 2
        );
      }),
    )
    .toBe(true);
  await table.locator('.t-table__content').evaluate((element) => {
    element.scrollLeft = 0;
  });
}
