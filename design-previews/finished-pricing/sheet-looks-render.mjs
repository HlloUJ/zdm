import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const file = name => fileURLToPath(new URL('review/' + name, import.meta.url));
const source = new URL('review/looks.html', import.meta.url).href;
const versions = [
  ['07', '轻线留白', '缺价用浅杏色提示'],
  ['08', '金额优先', '只给空值铺浅色底'],
  ['09', '同款分组', '同款规格共用底色'],
  ['10', '紧凑表格', '空值下方加短虚线'],
  ['11', '缺价定位', '规格旁列出待填项'],
];
const viewport = { width: 1745, height: 860 };
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'zh-CN', reducedMotion: 'reduce' });
  const errors = new Set();
  page.on('pageerror', e => errors.add(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.add(m.text().slice(0, 180)); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.add(r.url().slice(0, 120)); });
  page.setDefaultTimeout(5000);
  await page.context().setOffline(true);
  console.log('Chromium', browser.version(), viewport);
  const filters = page.locator('.sheet-board .t-radio-button');
  const nav = page.locator('.look-review .t-radio-button');
  const field = (row, col) => page.locator('[data-row="' + row + '"][data-field="' + col + '"]');
  const toggle = page.locator('.toggle-screen');
  const board = page.locator('.sheet-board');
  const first = page.locator('.pending-levels').first();
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, img => img.decode()));
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await Promise.all(document.getAnimations().filter(x => x instanceof CSSTransition).map(a => a.finished.catch(() => {})));
  });
  async function select(id) {
    await nav.nth(Number(id) - 6).click();
    await page.locator(id === '06' ? '.sheet-board:not([data-look])' : '[data-look="' + id + '"]').waitFor();
    await page.mouse.move(0, 0);
    await settle();
  }
  const checkHighlight = async (row, col) => {
    await settle();
    assert.ok(await field(row, col).evaluate(el => {
      const td = el.closest('td');
      const isGray = cell => getComputedStyle(cell).backgroundColor === 'rgb(243, 243, 243)';
      const grid = el.closest('.grid-box');
      return Array.from(td.parentElement.cells).every(isGray)
        && Array.from(grid.querySelectorAll('tr')).every(tr => isGray(tr.cells[td.cellIndex]))
        && grid.querySelectorAll('tr[data-active-row]').length === 1;
    }), '行、列和表头应同时恢复原浅灰色');
  };
  const emptyStyle = () => page.locator('.sheet-value.blank').evaluateAll(fields =>
    fields.map(field => ({
      fill: getComputedStyle(field).backgroundColor,
      text: getComputedStyle(field, '::before').color,
      mark: getComputedStyle(field.parentElement, '::after').content,
    })));
  const sourceStyles = () => board.locator('.price-source-badge').evaluateAll(items => items.map(item => {
    const style = getComputedStyle(item);
    return [item.innerText, style.backgroundColor, style.color, style.font, style.borderRadius, style.width, style.height];
  }));
  const selected = new URL('07.html', source).href;
  await page.goto(selected);
  await field(0, 3).waitFor();
  await page.mouse.move(0, 0);
  await settle();
  assert.equal(await board.getAttribute('data-look'), '07');
  assert.equal(await nav.count(), 0);
  const hints = await emptyStyle();
  assert.ok(hints.length === 9 && hints.every(style => style.mark === 'none'));
  const badges = await sourceStyles();
  assert.ok(badges.some(([name]) => name === '手') && badges.some(([name]) => name === '跟'));
  assert.ok(badges.every(([name, bg]) => (name === '跟') === (bg === 'rgba(0, 0, 0, 0)')));
  const selectedImage = await page.screenshot({ animations: 'disabled' });
  await field(3, 5).hover();
  await checkHighlight(3, 5);
  await page.screenshot({ path: file('07-hover.png'), animations: 'disabled' });
  await field(3, 5).click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await checkHighlight(4, 6);
  assert.ok(await field(3, 1).evaluate(el => getComputedStyle(el.closest('td')).backgroundColor !== 'rgb(243, 243, 243)'));
  await page.keyboard.press('ArrowRight');
  await checkHighlight(4, 7);
  await field(1, 2).hover();
  await checkHighlight(1, 2);
  await page.mouse.move(0, 0);
  await checkHighlight(4, 7);
  await page.locator('.sheet-search input').click();
  assert.equal(await board.locator('[data-active-column], [data-active-row]').count(), 0);
  await board.locator('.t-table__content').evaluate(el => el.scrollLeft = el.scrollWidth);
  await field(2, 20).hover();
  await checkHighlight(2, 20);
  await page.mouse.move(0, 0);
  assert.equal(await board.locator('[data-active-column], [data-active-row]').count(), 0);
  console.log('07 独立预览、普通模式下键盘与鼠标交替、移出恢复、末列定位正常');

  const strips = [];
  for (const [id, name, note] of versions) {
    await page.goto('about:blank'); // Hash changes intentionally keep drafts and filters.
    await page.goto(source + '?page#' + id);
    await page.locator('[data-look="' + id + '"]').waitFor();
    await page.mouse.move(0, 0);
    await settle();
    assert.equal(await nav.count(), 0);
    assert.match(await filters.first().innerText(), /200/);
    assert.match(await filters.last().innerText(), /24/);
    assert.equal(await page.locator('.sheet-value').count(), 210);
    assert.equal(await page.locator('.price-source-badge').count(), 110);
    assert.ok(await page.locator('.sheet-value.blank').evaluateAll(fields =>
      fields.length === 9 && fields.every(field => getComputedStyle(field.closest('td')).outlineStyle === 'none'
        && getComputedStyle(field, '::before').content.includes(field.dataset.placeholder))));
    const clip = await page.evaluate(() => {
      const first = document.querySelector('.grid-box th').getBoundingClientRect();
      const right = document.querySelector('.grid-box th:nth-child(6)').getBoundingClientRect().right;
      const bottom = document.querySelector('.grid-box tbody tr:nth-child(3)').getBoundingClientRect().bottom;
      return { x: first.x, y: first.y, width: right - first.x, height: bottom - first.y };
    });
    assert.ok(await page.locator('.zdm-admin-pagination').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    const image = await page.screenshot({ path: file(id + '.png'), animations: 'disabled' });
    if (id === '07') assert.ok(image.equals(selectedImage), '07 独立预览应与对比入口的 07 图稿一致');
    if (id === '07' || id === '08') {
      assert.deepEqual(await emptyStyle(), hints, '指导价、系数和拿货价的空值提示应一致');
      assert.deepEqual(await sourceStyles(), badges, '07 和 08 的指导价与门店价跟随和手工按钮样式应一致');
    }
    if (id === '10') assert.ok(await page.locator('.grid-box .t-table__content').evaluate(el => el.scrollHeight === el.clientHeight));
    if (id === '09') assert.equal(await page.locator('tr.tinted-product').count(), 5);
    if (id === '11') assert.equal(await first.innerText(), '待填 B');
    await field(1, 4).hover();
    await checkHighlight(1, 4);
    await filters.last().click();
    await page.mouse.move(0, 0);
    await settle();
    assert.equal(await page.locator('[data-spec]').nth(2).getAttribute('data-spec'), '751074');
    strips.push({ id, name, note, src: 'data:image/png;base64,' + (await page.screenshot({ clip, animations: 'disabled' })).toString('base64') });
    await toggle.click();
    await settle();
    await field(1, 3).hover();
    await checkHighlight(1, 3);
    await field(1, 3).click();
    await page.keyboard.press('ArrowDown');
    await checkHighlight(2, 3);
    await page.keyboard.press('ArrowRight');
    await checkHighlight(2, 4);
    await page.keyboard.type('1290');
    await page.keyboard.press('Tab');
    assert.equal(await field(2, 3).innerText(), '1.50');
    assert.equal(await page.locator('.unsaved').innerText(), '1 个规格未保存');
    if (id === '08') {
      // Compare a pinned header against the real columns after both scroll directions.
      await board.locator('.zdm-admin-pagination .t-select').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '20 条/页' }).click();
      await field(19, 20).waitFor();
      await page.mouse.move(2, 2);
      await settle();
      await board.evaluate(el => {
        const height = el.querySelector('.grid-box tbody tr').getBoundingClientRect().height;
        el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / height) * height;
      });
      await settle();
      const scroll = board.locator('.grid-box .t-table__content');
      await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      await settle();
      await field(14, 16).hover();
      await checkHighlight(14, 16);
      assert.ok(await board.evaluate(el => {
        const bar = el.querySelector('.zdm-admin-list-layout__toolbar').getBoundingClientRect();
        const header = el.querySelector('.t-table__affixed-header-elm');
        const body = el.querySelector('.t-table__content');
        const cells = body.querySelector('tbody tr').cells;
        return bar.top === 0 && Math.abs(bar.bottom - header.getBoundingClientRect().top) < 1
          && body.scrollHeight === body.clientHeight && body.scrollLeft > 0 && body.scrollLeft === header.scrollLeft
          && Array.from(header.querySelectorAll('th')).every((th, i) =>
            Math.abs(th.getBoundingClientRect().left - cells[i].getBoundingClientRect().left) < 1);
      }), '横向滚动到 J 级后，表头与单元格应对齐');
      await page.screenshot({ path: file('08-hover.png'), animations: 'disabled' });
    }
    await page.keyboard.press('Escape');
    await page.locator('.sheet-board:not(.expanded)').waitFor();
    console.log(id, name, '缺价筛选、普通及全屏行列高亮、键盘录入和退出通过');
  }

  await page.goto(source);
  await nav.first().waitFor();
  await select('11');
  await field(0, 4).click();
  await page.keyboard.type('2450');
  await page.keyboard.press('Tab');
  assert.equal(await first.innerText(), '');
  await filters.last().click();
  for (const [id] of [['06'], ...versions]) {
    await select(id);
    assert.equal(await field(0, 4).innerText(), '2,450.00');
    assert.equal(await page.locator('.unsaved').innerText(), '1 个规格未保存');
    assert.equal(await page.locator('[data-spec]').nth(2).getAttribute('data-spec'), '751074');
  }
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.getByText('已在预览中保存 1 个规格的修改').waitFor();
  assert.match(await filters.last().innerText(), /23/);
  await filters.first().click();
  await page.locator('.zdm-admin-pagination').getByText('2', { exact: true }).click();
  await select('09');
  assert.equal(await page.locator('[data-spec]').first().getAttribute('data-spec'), '283405');
  for (const width of [1280, 1120]) {
    await page.setViewportSize({ width, height: 776 });
    await settle();
    for (const [id] of versions) {
      await select(id);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth
        && document.querySelector('.zdm-admin-pagination').getBoundingClientRect().bottom <= innerHeight));
    }
  }
  await page.locator('.sheet-search input').fill('861207');
  await settle();
  assert.equal(await page.locator('[data-spec]').count(), 1);
  await page.locator('.grid-box .t-link').first().click();
  await page.locator('.t-drawer:visible .spec-attributes').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.t-drawer--open').waitFor({ state: 'detached' });
  await page.locator('.t-drawer .spec-attributes').waitFor({ state: 'detached' });
  assert.deepEqual([...errors], []);
  console.log('跨方案保留输入、筛选、分页、部分保存、单规格详情和窄屏通过');

  // Each strip comes straight from the same three rows of the filtered preview, at 1:1.
  await page.setViewportSize({ width: 1120, height: 1350 });
  await page.evaluate(async strips => {
    const main = document.createElement('main');
    main.id = 'samples';
    document.body.replaceChildren(main);
    for (const { id, name, note, src } of strips) {
      const row = document.createElement('section');
      const label = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = id + '  ' + name;
      const desc = document.createElement('span');
      desc.textContent = note;
      label.append(title, desc);
      const img = new Image();
      img.src = src;
      row.append(label, img);
      main.append(row);
      await img.decode();
    }
  }, strips);
  await page.addStyleTag({ content: `
    #samples { display: grid; gap: var(--td-size-4); background: var(--td-bg-color-page); }
    #samples section { display: grid; grid-template-columns: 156px auto; align-items: center;
      background: var(--td-bg-color-container); padding: var(--td-size-6); }
    #samples section div { display: grid; gap: var(--td-size-3); padding-inline-start: var(--td-size-3); }
    #samples strong { color: var(--td-text-color-primary); font: var(--td-font-title-small); white-space: pre; }
    #samples span { font: var(--td-font-body-small); }
  ` });
  await page.locator('#samples').screenshot({ path: file('looks.png') });
} finally {
  await browser.close();
}
