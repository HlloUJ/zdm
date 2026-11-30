import assert from 'node:assert/strict';
import path from 'node:path';

export async function renderDragSelection(page, source, out) {
  const form = page.locator('.t-dialog:visible');
  const board = form.locator('.ds-workspace');
  const drawer = page.locator('.t-drawer__content-wrapper:visible');
  const area = name => board.locator('[data-zone="' + name + '"]');
  const card = id => area('A').locator('[data-product="' + id + '"]');
  const member = id => area('B').locator('[data-member="' + id + '"]');
  const receipt = name => area('C').locator('tbody tr').filter({ has: page.getByLabel(name, { exact: true }) }).locator('td')
    .evaluateAll(cells => cells.map(cell => cell.querySelector('.bh-product-name')?.getAttribute('aria-label') ?? cell.textContent));
  const amount = () => area('C').locator('.ds-receipt-total').innerText();
  const quantityTotal = area('C').getByRole('status', { name: '数量合计' });
  const emptyTotals = area('C').locator('.ds-receipt-total .ds-total-empty');
  const noBundlePrice = area('C').getByText('无组合价', { exact: true });
  const color = node => node.evaluate(el => getComputedStyle(el).color);
  const themeColor = token => board.evaluate((el, name) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(' + name + ')';
    el.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return resolved;
  }, token);
  const suggestions = area('A').locator('.ds-suggestions-popup:visible li');
  const suggestedIds = () => suggestions.evaluateAll(rows => rows.map(row => row.title));
  const stockFilter = area('A').getByRole('checkbox', { name: '仅看有货', exact: true });
  const toggleStock = () => area('A').getByText('仅看有货', { exact: true }).click();
  const search = area('A').getByRole('button', { name: '查询', exact: true });
  const cornerCard = card('720045');
  const soldOutTag = cornerCard.locator('.t-tag--warning').filter({ hasText: '已售完' });
  const cornerMember = member('720045');
  async function checkSoldOutMember(quantity) {
    const tag = cornerMember.locator('.t-tag--warning').filter({ hasText: '已售完' });
    const name = cornerMember.getByRole('button', { name: '透明防撞护角', exact: true });
    assert.equal(await area('B').getByText('已售完', { exact: true }).count(), 1);
    assert.equal(await tag.innerText(), '已售完');
    const [badge, title] = await Promise.all([tag.boundingBox(), name.boundingBox()]);
    assert.ok(badge.x + badge.width < title.x && Math.abs(badge.y + badge.height / 2 - title.y - title.height / 2) < 1,
      '已选清单中，售完标签在商品名称之前且垂直居中');
    assert.equal(await cornerMember.locator('input').inputValue(), quantity);
  }
  const leg = '720041';
  async function checkMissingPriceMember(id, name, theme = 'warning') {
    const tag = member(id).locator('.bo-product > .t-tag--' + theme).filter({ hasText: /^缺价$/ });
    assert.equal(await tag.evaluate(el => el.nextElementSibling?.querySelector('.bo-name')?.textContent), name);
  }
  async function open(editor) {
    await page.goto(source + '?' + new URLSearchParams({ v: '01', rev: '34', plan: '01', editor, editorRev: '26' }));
    await board.waitFor();
    const typeField = area('A').locator('.ds-type-input');
    const prompt = '请选择成品/配件/服务';
    assert.ok(await typeField.getByText(prompt, { exact: true }).isVisible()
      || await typeField.getByPlaceholder(prompt, { exact: true }).isVisible());
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
  async function capture(name) {
    await page.mouse.move(0, 0);
    await form.screenshot({ path: path.join(out, name), animations: 'disabled' });
  }
  async function checkMemberError(field, message) {
    const tip = area('B').getByRole('alert');
    assert.equal(await tip.innerText(), message);
    const border = await field.evaluate(el => {
      const style = getComputedStyle(el);
      return [style.borderStyle, style.borderWidth, style.borderColor];
    });
    assert.deepEqual(border, ['solid', '1px', await themeColor('--td-error-color')]);
    const [box, text] = await Promise.all([field.boundingBox(), tip.boundingBox()]);
    const gap = text.y - (box.y + box.height);
    assert.ok(Math.abs(box.x - text.x) < 1 && gap >= 0 && gap <= 8, '错误提示紧跟控件下方并左对齐');
  }
  async function checkDropFeedback(id, name) {
    const surface = area('B').locator('.ds-drop-surface');
    const sourceCard = card(id);
    await sourceCard.hover({ position: { x: 12, y: 16 } });
    const box = await surface.boundingBox();
    const source = await sourceCard.boundingBox();
    await page.evaluate(() => {
      const original = DataTransfer.prototype.setDragImage;
      DataTransfer.prototype.setDragImage = function (image, x, y) {
        DataTransfer.prototype.setDragImage = original;
        window.bundleDragImage = { label: image.textContent, height: image.offsetHeight,
          thumbnail: Boolean(image.querySelector('.bo-thumb')), buttons: image.querySelectorAll('button').length };
        original.call(this, image, x, y);
      };
    });
    await page.mouse.down();
    await page.mouse.move(source.x + 24, source.y + 20, { steps: 3 });
    await page.mouse.move(box.x + 90, box.y + 84, { steps: 8 });
    await page.mouse.move(box.x + 91, box.y + 85);
    await area('B').getByText('松开即可加入', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.bundleDragImage), { label: name, height: 36, thumbnail: true, buttons: 0 });
    assert.deepEqual(await surface.boundingBox(), box);
    assert.ok(await surface.evaluate(el => {
      const edge = getComputedStyle(el, '::after');
      const header = el.querySelector('thead');
      return edge.borderStyle === 'dashed' && edge.borderWidth === '2px' && edge.pointerEvents === 'none'
        && (!header || Number(edge.zIndex) > Number(getComputedStyle(header).zIndex));
    }));
    await page.mouse.up();
    await member(id).waitFor();
    assert.equal(await board.locator('.ds-drop-active').count(), 0);
    assert.equal(await page.locator('.ds-drag-preview').count(), 0);
  }
  async function checkLayout() {
    const [all, a, b, c] = await Promise.all([board, area('A'), area('B'), area('C')].map(element => element.boundingBox()));
    assert.deepEqual(await board.getByRole('heading').allTextContents(), ['待选商品', '已选商品', '价格明细']);
    assert.equal(await area('A').locator('.ds-card-foot button').count(), 0);
    assert.equal(await area('A').locator('.ds-card .bo-meta').count(), await area('A').locator('.ds-card').count());
    const cardTitles = await area('A').locator('.ds-card').evaluateAll(cards => cards.map(card => ({
      id: card.dataset.product, title: card.querySelector('.bo-name').textContent,
      prefix: card.querySelector('.bh-card-product-id')?.textContent.trim(),
    })));
    for (const { id, title, prefix } of cardTitles) {
      assert.equal(prefix, id);
      assert.ok(title.startsWith(id + ' '), title);
    }
    assert.equal(await card('812041').locator('.bo-meta').innerText(), '餐桌');
    assert.equal(await card(leg).locator('.bo-meta').innerText(), '桌腿');
    assert.equal(await card('630012').locator('.bo-meta').innerText(), '未设置门店分类');
    const prices = await area('A').locator('.ds-card-price').allTextContents();
    for (const price of prices) assert.match(price, /^¥(?:缺价|[\d,]+\.\d{2}(?:～[\d,]+\.\d{2})?)$/);
    assert.equal(await form.locator('.t-dialog__header:visible').count(), 0);
    assert.equal(await board.getByText(/^[ABC]区$|拖入右侧清单，或点加号挑选/).count(), 0);
    assert.ok(a.y < 40);
    assert.ok(Math.abs(a.width - all.width * 0.6) < 1);
    assert.ok(Math.abs(a.y - b.y) < 1 && Math.abs(a.y + a.height - c.y - c.height) < 1);
    assert.ok(a.height > b.height && a.height > c.height && b.x > a.x && c.y > b.y);
    const imageHeights = await area('A').locator('.ds-card .bo-thumb')
      .evaluateAll(images => images.map(image => Math.round(image.getBoundingClientRect().height)));
    assert.equal(new Set(imageHeights).size, 1);
    for (const zone of ['B', 'C']) {
      const aligned = await area(zone).locator('table').evaluate(table => {
        const cells = table.tBodies[0].rows[0].cells;
        return [...table.tHead.rows[0].cells].every((heading, i) => {
          const cell = cells[i];
          const left = node => node.getBoundingClientRect().left + parseFloat(getComputedStyle(node).paddingLeft);
          return getComputedStyle(heading).textAlign === 'left' && getComputedStyle(cell).textAlign === 'left'
            && Math.abs(left(heading) - left(cell)) < 1;
        });
      });
      assert.ok(aligned, '表头和数据对齐 ' + zone);
    }
    const columns = await area('C').evaluate(el => {
      function textStart(node) {
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let text;
        while ((text = walker.nextNode())) {
          const offset = text.textContent.search(/\S/);
          if (offset < 0) continue;
          const range = document.createRange();
          range.setStart(text, offset);
          range.setEnd(text, offset + 1);
          return range.getBoundingClientRect().left;
        }
      }
      return [3, 4].map((n, i) => [
        textStart(el.querySelector('th:nth-child(' + n + ')')),
        textStart(el.querySelector('tbody td:nth-child(' + n + ')')),
        textStart(el.querySelector(i ? '.ds-receipt-total > :last-child' : '.ds-total-quantity')),
      ]);
    });
    for (const starts of columns) assert.ok(Math.max(...starts) - Math.min(...starts) < 1, '表头、明细、合计文字对齐');
    assert.ok(columns[1][0] - columns[0][0] >= 71, '数量和小计留足间距');
    const overflowingPrices = await area('C').locator('tbody td:is(:nth-child(2), :nth-child(4)), tfoot td:last-child').evaluateAll(cells =>
      cells.filter(cell => {
        const text = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, {
          acceptNode: node => node.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
        }).nextNode();
        const range = document.createRange();
        range.selectNodeContents(text);
        const rects = [...range.getClientRects()];
        const lineHeight = parseFloat(getComputedStyle(text.parentElement).lineHeight);
        return !rects.length || rects.some(rect => Math.abs(rect.top - rects[0].top) > lineHeight / 2)
          || range.getBoundingClientRect().right > cell.getBoundingClientRect().right + 1;
      }).map(cell => cell.textContent));
    assert.deepEqual(overflowingPrices, [], '单价、小计与合计各自完整显示在一行内');
  }
  async function checkMissingPriceTip(label, capture = false) {
    await label.hover();
    const reason = page.locator('.t-tooltip:visible').getByText('部分商品缺价', { exact: true });
    await reason.waitFor();
    const text = await label.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rect = range.getBoundingClientRect();
      return rect.left + rect.width / 2;
    });
    const arrow = await page.locator('.t-tooltip:visible .t-popup__arrow').boundingBox();
    assert.ok(Math.abs(arrow.x + arrow.width / 2 - text) <= 1.5, '气泡箭头对准「无组合价」文字中心');
    if (capture) {
      const target = await label.boundingBox();
      const bubble = await page.locator('.t-tooltip:visible').boundingBox();
      const y = Math.floor(Math.min(target.y, bubble.y) - 12);
      await page.screenshot({ path: path.join(out, 'editor-01-v26-missing.png'), animations: 'disabled',
        clip: { x: Math.floor(bubble.x - 20), y, width: Math.ceil(bubble.width + 40),
          height: Math.ceil(Math.max(target.y + target.height, bubble.y + bubble.height) - y + 12) } });
    }
    await page.mouse.move(0, 0);
    await reason.waitFor({ state: 'hidden' });
  }
  async function checkReceiptExample() {
    async function addItem(id) {
      await card(id).dragTo(area('B'), { sourcePosition: { x: 12, y: 16 }, targetPosition: { x: 45, y: 52 } });
      await member(id).waitFor();
    }
    async function checkHeaderBackground() {
      const backgrounds = await area('C').locator('thead, thead > tr, thead th')
        .evaluateAll(nodes => [...new Set(nodes.map(node => getComputedStyle(node).backgroundColor))]);
      assert.deepEqual(backgrounds, [await themeColor('--td-bg-color-container')], '价格明细整行表头和列间隙应为同一底色');
    }
    async function columnGap() {
      const gaps = await area('C').locator('thead tr').evaluate(row => {
        const columns = [...row.cells].map(cell => cell.getBoundingClientRect());
        return columns.slice(1).map((column, i) => column.left - columns[i].right);
      });
      assert.ok(Math.min(...gaps) >= 0 && Math.max(...gaps) - Math.min(...gaps) < 1, '剩余空间均分给三处列间距 ' + gaps);
      return gaps[0];
    }
    await open('new');
    const total = area('C').locator('tfoot .bh-money');
    await addItem('810032');
    assert.equal(await total.innerText(), '¥32.00');
    await checkHeaderBackground();
    const shortGap = await columnGap();
    await member('810032').getByRole('button', { name: '移出黄铜拉手' }).click();
    for (const id of ['812003', '812019', '812041']) await addItem(id);
    const input = member('812003').locator('input');
    await input.fill('3');
    await input.press('Tab');
    assert.equal(await total.innerText(), '¥8,680.00～10,480.00');
    const rangeGap = await columnGap();
    assert.ok(shortGap > rangeGap + 1, '区间金额应收窄列间距');
    await checkLayout();
    const name = area('C').getByLabel('云白岩板伸缩餐桌', { exact: true });
    assert.ok((await name.innerText()).endsWith('...'));
    assert.equal(await area('C').getByLabel('云白岩板餐桌', { exact: true }).innerText(), '云白岩板餐桌');
    await name.hover();
    const tip = page.locator('.bh-full-name-tip:visible').getByText('云白岩板伸缩餐桌', { exact: true });
    await tip.waitFor();
    await page.mouse.move(0, 0);
    await tip.waitFor({ state: 'hidden' });
    const scroll = area('C').locator('.ds-scroll');
    assert.ok(await scroll.evaluate(el => {
      const first = el.querySelector('tbody td');
      const style = getComputedStyle(first);
      const nameWidth = parseFloat(getComputedStyle(first.querySelector('.bh-product-name')).maxInlineSize);
      const contentWidth = first.offsetWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const footer = el.querySelector('tfoot').getBoundingClientRect();
      return Math.abs(contentWidth - nameWidth) <= 1 && el.scrollWidth <= el.clientWidth + 1
        && Math.abs(footer.bottom - el.getBoundingClientRect().bottom) <= 1 && first.offsetHeight < 48;
    }), '名称按六个汉字排宽，常见区间价格完整显示，合计位于面板底部');
    await input.fill('4');
    await input.press('Tab');
    assert.equal(await total.innerText(), '¥10,660.00～12,860.00');
    const longerGap = await columnGap();
    assert.ok(rangeGap > longerGap + 1, '明细金额位数相同，仅总价加长也应收窄间距');
    await addItem('720016');
    await noBundlePrice.waitFor();
    await checkMissingPriceMember('720016', '五金桌腿');
    assert.equal(await member('812019').getByText('缺价', { exact: true }).count(), 0);
    assert.ok(await columnGap() > longerGap + 1, '无组合价时按最长小计释放空间');
    await member('720016').getByRole('button', { name: '移出五金桌腿' }).click();
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 1100, height: 720 });
    await input.fill('123456789');
    await input.press('Tab');
    await checkLayout();
    assert.ok(await scroll.evaluate(el => {
      el.scrollLeft = el.scrollWidth;
      const amount = el.querySelector('tfoot .bh-money').getBoundingClientRect();
      return el.scrollLeft > 0 && amount.right <= el.getBoundingClientRect().right + 1;
    }), '极长金额可在明细区横向查看到末尾');
    await page.setViewportSize(viewport);

    await open('2');
    await member('812019').locator('input').fill('1');
    for (const id of ['810032', '720041', '720043', '720042']) await addItem(id);
    const matQuantity = member('720042').locator('input');
    await matQuantity.fill('10');
    await matQuantity.press('Tab');
    assert.equal(await total.innerText(), '¥2,754.00～3,354.00');
    await area('C').locator('thead.t-table__header--fixed').waitFor();
    await checkHeaderBackground();
    await area('C').screenshot({ path: path.join(out, 'editor-01-v26-receipt.png'), animations: 'disabled' });
    assert.ok(await scroll.evaluate(el => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop > 0 && Math.abs(el.querySelector('thead').getBoundingClientRect().top - el.getBoundingClientRect().top) < 1;
    }), '滚动价格明细时表头固定在顶部');
    await checkHeaderBackground();
  }
  async function checkCatalogSearch() {
    const filters = area('A').getByRole('search', { name: '待选商品查询' });
    const input = filters.getByPlaceholder('请输入商品名称/ID');
    const categoryField = filters.getByPlaceholder('请选择门店分类');
    const reset = filters.getByRole('button', { name: '重置', exact: true });
    const panel = filters.locator('.selection-category-panel');
    async function openCategories() {
      await panel.waitFor({ state: 'hidden' });
      await filters.locator('.ds-category-input').hover();
      await panel.waitFor({ state: 'visible' });
    }
    const items = area('A').locator('[data-product]');
    const ids = () => items.evaluateAll(cards => cards.map(el => el.dataset.product));
    async function pickCategory(label) {
      const before = await ids();
      await panel.getByRole('button', { name: label, exact: true }).click();
      await panel.waitFor({ state: 'hidden' });
      assert.equal(await categoryField.inputValue(), label);
      assert.deepEqual(await ids(), before, '选择分类只回填输入框');
    }
    const initial = await ids();
    assert.equal(await stockFilter.isChecked(), true);
    assert.ok(!initial.includes('720045') && initial.includes('630012'));
    assert.equal(await filters.locator('.t-form__label:visible').count(), 0);
    assert.equal(await input.inputValue(), '');
    assert.ok(await categoryField.isVisible());
    await input.fill('桌腿');
    await suggestions.first().waitFor();
    assert.deepEqual(await suggestedIds(), ['720016', '720041']);
    assert.deepEqual(await ids(), initial);
    await suggestions.filter({ hasText: '可调节金属桌腿' }).click();
    assert.equal(await input.inputValue(), '可调节金属桌腿');
    assert.deepEqual(await ids(), initial, '点击联想项只回填商品');
    await search.click();
    assert.deepEqual(await ids(), ['720041']);
    await input.fill('812019');
    await input.press('Enter');
    assert.deepEqual(await ids(), ['720041'], '输入框回车不会提交查询');
    await search.click();
    assert.deepEqual(await ids(), ['812019']);
    await input.fill('透明防撞护角');
    await suggestions.first().waitFor({ state: 'hidden' });
    await search.click();
    assert.deepEqual(await ids(), []);
    await toggleStock();
    await input.fill('720045');
    await suggestions.filter({ hasText: '透明防撞护角' }).waitFor();
    assert.deepEqual(await suggestedIds(), ['720045']);
    await search.click();
    assert.deepEqual(await ids(), ['720045']);
    await toggleStock();
    assert.deepEqual(await ids(), ['720045'], '勾选库存条件后等待查询');
    await search.click();
    assert.deepEqual(await ids(), []);
    await input.fill('5');
    await suggestions.filter({ hasText: '812065' }).waitFor();
    assert.deepEqual(await suggestedIds(), ['812065'], '联想保留同样匹配数字的已上架成品');
    await search.click();
    assert.deepEqual(await ids(), ['812065']);
    await toggleStock();
    assert.deepEqual(await ids(), ['812065'], '取消勾选后也等待查询');
    await search.click();
    assert.deepEqual(await ids(), ['812065', '720045']);
    await toggleStock();
    await input.fill('配送');
    await suggestions.filter({ hasText: '同城配送' }).waitFor();
    assert.deepEqual(await suggestedIds(), ['630012']);
    await search.click();
    assert.deepEqual(await ids(), ['630012']);
    await toggleStock();
    await reset.click();
    assert.equal(await stockFilter.isChecked(), true);
    assert.deepEqual(await ids(), initial);
    await openCategories();
    const triggerBox = await filters.locator('.ds-category-input').boundingBox();
    const barBox = await filters.boundingBox();
    const finishedBox = await panel.boundingBox();
    assert.ok(Math.abs(finishedBox.x - triggerBox.x) <= 2 && finishedBox.y >= triggerBox.y + triggerBox.height - 1,
      '分类面板在分类框的正下方打开');
    await panel.getByRole('tab', { name: '配件' }).hover();
    await panel.getByRole('button', { name: '拉手', exact: true }).waitFor();
    const accessoryBox = await panel.boundingBox();
    assert.ok(finishedBox.width >= triggerBox.width - 1 && accessoryBox.width > finishedBox.width + 4,
      '面板随当前分类内容收放 ' + finishedBox.width + ' / ' + accessoryBox.width);
    assert.ok(accessoryBox.x + accessoryBox.width <= barBox.x + barBox.width + 1, '面板宽度限制在待选商品区内');
    const viewport = page.viewportSize();
    for (const width of [3200, 2020, 1694, 1455, 1320, 1120]) {
      await page.setViewportSize({ ...viewport, width });
      const controls = await filters.locator('.ds-query-fields > .t-form__item, .ds-query-actions button')
        .evaluateAll(nodes => nodes.map(node => {
          const box = node.getBoundingClientRect();
          return { start: box.left, end: box.right, centerY: box.top + box.height / 2 };
        }));
      assert.equal(controls.length, 6);
      const centers = controls.map(control => control.centerY);
      assert.ok(Math.max(...centers) - Math.min(...centers) < 1, width + 'px 筛选条件与操作按钮同排');
      assert.ok(controls.slice(1).every((control, i) => control.start > controls[i].end), width + 'px 控件之间留有间距');
      for (const kind of ['配件', '成品现货']) {
        await panel.getByRole('tab', { name: kind }).hover();
        await panel.getByRole('tabpanel', { name: kind + '类目' }).waitFor();
        const fit = await panel.evaluate(el => {
          const body = el.querySelector('.catalog-hover-content');
          const box = el.getBoundingClientRect();
          const end = Math.max(...Array.from(body.querySelectorAll('.category-choice'), item => item.getBoundingClientRect().right));
          const gutter = body.offsetWidth - body.clientWidth;
          return { right: box.right, outerRight: el.closest('.t-popup__content').getBoundingClientRect().right,
            limit: el.closest('[role="search"]').getBoundingClientRect().right,
            unused: body.getBoundingClientRect().right - end - gutter };
        });
        assert.ok(fit.right <= fit.limit + 1 && fit.unused >= -1, '分类面板和选项没有越界');
        assert.ok(fit.unused <= 2 && fit.outerRight - fit.right <= 2, kind + ' ' + width + 'px 多余留白 ' + JSON.stringify(fit));
      }
    }
    await page.setViewportSize(viewport);
    await panel.getByRole('tab', { name: '配件' }).hover();
    await panel.getByRole('button', { name: '脚垫', exact: true }).waitFor();
    await form.screenshot({ path: path.join(out, 'editor-01-v26-categories.png'), animations: 'disabled' });
    await panel.getByRole('tab', { name: '成品现货' }).hover();
    await panel.getByRole('button', { name: '餐边柜', exact: true }).waitFor();
    assert.equal(await panel.getByRole('button', { name: '折叠餐台', exact: true }).count(), 0);
    await pickCategory('餐边柜');
    await search.click();
    assert.deepEqual(await ids(), []);
    await openCategories();
    await panel.getByRole('tab', { name: '配件' }).hover();
    await pickCategory('拉手');
    await search.click();
    assert.deepEqual(await ids(), ['810032']);
    await openCategories();
    await panel.getByRole('tab', { name: '配件' }).hover();
    await pickCategory('家具五金');
    await search.click();
    assert.deepEqual(await ids(), ['720016', '810032', '720041', '720046']);
    await openCategories();
    await pickCategory('桌腿');
    await toggleStock();
    assert.deepEqual(await ids(), ['720016', '810032', '720041', '720046'], '库存筛选不提交待查询的门店分类');
    await input.press('Enter');
    assert.deepEqual(await ids(), ['720016', '810032', '720041', '720046']);
    await search.click();
    assert.deepEqual(await ids(), ['720016', '720041']);
    await input.fill('72004');
    await search.click();
    assert.deepEqual(await ids(), ['720041']);
    await filters.locator('.ds-category-input').hover();
    await filters.locator('.ds-category-input .t-input__suffix-clear').click();
    assert.equal(await categoryField.inputValue(), '');
    assert.deepEqual(await ids(), ['720041'], '清除分类后也等待查询');
    await search.click();
    assert.ok((await ids()).includes('720042'));
    await reset.click();
    await filters.locator('.ds-type-input').click();
    const option = name => filters.locator('.t-select-option:visible').getByText(name, { exact: true });
    await option('配件').click();
    await option('服务').click();
    const tags = filters.locator('.ds-selected-types:visible .t-tag');
    assert.deepEqual(await tags.allTextContents(), ['配件', '服务']);
    assert.deepEqual(await ids(), initial, '选择多个商品类型后等待查询');
    await search.click();
    assert.ok((await ids()).includes('720016') && (await ids()).includes('630001') && !(await ids()).includes('812003'));
    await filters.locator('.ds-type-input').click();
    await tags.filter({ hasText: '配件' }).locator('.t-tag__icon-close').click();
    assert.deepEqual(await tags.allTextContents(), ['服务']);
    await search.click();
    assert.deepEqual(await ids(), ['630001', '630012']);
    await openCategories();
    assert.deepEqual(await panel.getByRole('tab').allTextContents(), ['成品现货', '配件']);
    await panel.getByRole('tab', { name: '成品现货' }).hover();
    await pickCategory('餐桌');
    await search.click();
    assert.deepEqual(await ids(), []);
    await reset.click();
    assert.equal(await input.inputValue(), '');
    assert.deepEqual(await ids(), initial);
    assert.equal(await quantityTotal.innerText(), '7');
  }
  async function checkScrolledHeader() {
    const covered = await area('B').locator('.ds-scroll').evaluate(async el => {
      const header = el.querySelector('thead');
      const controls = [...el.querySelectorAll('tbody tr:nth-child(2) .t-input-number :is(button, input)')];
      const headerTop = header.getBoundingClientRect().top;
      const middle = node => { const rect = node.getBoundingClientRect(); return rect.y + rect.height / 2; };
      el.scrollTop += middle(controls[0]) - middle(header);
      await new Promise(resolve => requestAnimationFrame(resolve));
      return el.scrollTop > 0 && Math.abs(header.getBoundingClientRect().top - headerTop) < 1
        && controls.length === 3 && controls.every(node => {
          const rect = node.getBoundingClientRect();
          return header.contains(document.elementFromPoint(rect.x + rect.width / 2, middle(node)));
        });
    });
    assert.ok(covered, '固定表头完整遮住滚入其下方的步进器');
  }
  async function checkDetail(target, name, { captureOverlay = false, closeOnMask = false, add = false } = {}) {
    await target.scrollIntoViewIfNeeded();
    const id = await target.evaluate(el => {
      const source = el.closest('[data-product],[data-member]');
      return source.dataset.product ?? source.dataset.member;
    });
    const alreadyPicked = await member(id).count() > 0;
    const offsets = () => board.locator('[data-zone]').evaluateAll(zones => zones.map(zone => zone.querySelector('.ds-scroll')?.scrollTop ?? 0));
    const before = await offsets();
    await target.click();
    await drawer.waitFor();
    assert.ok(await board.isVisible());
    assert.ok(await board.evaluate(el => Boolean(el.closest('[inert]'))));
    await drawer.locator('.t-drawer__header').click({ trial: true });
    assert.equal(await drawer.locator('.detail-product-summary .product-name').innerText(), name);
    assert.ok(await drawer.locator('.selection-sales-table').isVisible());
    const priceRow = drawer.locator('.detail-price-row');
    const action = priceRow.getByRole('button', { name: alreadyPicked ? '已添加到组合' : '添加到组合', exact: true });
    await action.waitFor();
    assert.equal(await action.isDisabled(), alreadyPicked);
    if (captureOverlay) {
      await page.mouse.move(0, 0);
      await page.screenshot({ path: path.join(out, 'editor-01-v26-detail.png'), animations: 'disabled' });
      await drawer.locator('.selection-description').getByRole('button').click();
      const media = page.locator('.t-dialog:visible').getByRole('img', { name: '商品图片' });
      await media.click({ trial: true });
      await page.keyboard.press('Escape');
      await media.waitFor({ state: 'hidden' });
      assert.ok(await drawer.isVisible());
    }
    if (add) {
      await action.click();
      assert.ok(await priceRow.getByRole('button', { name: '已添加到组合', exact: true }).isDisabled());
    }
    if (closeOnMask) await page.locator('.t-drawer--open .t-drawer__mask').click({ position: { x: 10, y: 60 } });
    else await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(await board.isVisible());
    assert.deepEqual(await offsets(), before);
    if (add) {
      assert.equal(await member(id).count(), 1);
      assert.equal(await member(id).locator('input').inputValue(), '1');
      assert.equal(await card(id).locator('.ds-picked').innerText(), '已挑选');
    }
  }
  await open('sample');
  await checkLayout();
  assert.equal(await form.evaluate(el => getComputedStyle(el.closest('.bh-editor-layer')).transitionDuration), '0s');
  assert.equal(await board.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  assert.equal(await area('A').getByText('已挑选', { exact: true }).count(), 4);
  assert.deepEqual(await receipt('可调节金属桌腿'), ['可调节金属桌腿', '¥90.00', '4', '¥360.00']);
  assert.equal(await noBundlePrice.innerText(), '无组合价');
  assert.deepEqual(await receipt('同城配送'), ['同城配送', '¥缺价', '1', '-']);
  await checkMissingPriceMember('630001', '上门安装');
  await checkMissingPriceMember('630012', '同城配送');
  assert.equal(await quantityTotal.innerText(), '7');
  for (const id of ['630001', '630012']) {
    const stepper = member(id).locator('.t-input-number');
    assert.equal(await stepper.locator('input').inputValue(), '1');
    assert.ok(await stepper.locator('input').isDisabled());
    assert.equal(await stepper.locator('button:disabled').count(), 2);
  }
  const brandBlue = await form.getByRole('button', { name: '确认新增' }).evaluate(el => getComputedStyle(el).backgroundColor);
  const warningColor = await themeColor('--td-warning-color-active');
  assert.equal(await color(quantityTotal), brandBlue);
  assert.equal(await card('630012').locator('.ds-card-price').innerText(), '¥缺价');
  assert.equal(await card('720016').locator('.ds-card-price').innerText(), '¥缺价');
  for (const text of [noBundlePrice, card('630012').locator('.bo-meta'), card('630012').locator('.ds-card-price'),
    card('720016').locator('.ds-card-price'), area('C').getByText('¥缺价', { exact: true }).first()]) {
    assert.equal(await color(text), warningColor);
  }
  await checkMissingPriceTip(noBundlePrice, true);
  for (const row of [area('B').locator('tbody td').first(), area('C').locator('tbody tr').first()]) {
    assert.equal(await row.evaluate(el => getComputedStyle(el).borderBottomStyle), 'dashed');
  }
  await capture('editor-01-v26.png');
  await checkCatalogSearch();
  const longTitle = card('812065').getByRole('button', { name: /^812065 云白岩板伸缩餐桌（/ });
  const fullTitle = await longTitle.getAttribute('aria-label');
  const visibleName = await longTitle.innerText();
  assert.ok(visibleName.endsWith('...') && visibleName !== fullTitle && fullTitle.startsWith(visibleName.slice(0, -3)));
  assert.ok(await longTitle.evaluate(el => Math.abs(el.clientHeight - 2 * parseFloat(getComputedStyle(el).lineHeight)) < 1));
  assert.equal(await card('812003').getByRole('button', { name: '812003 云白岩板餐桌', exact: true }).innerText(), '812003 云白岩板餐桌');
  const normalTitleColor = await color(longTitle);
  const idLabel = longTitle.locator('.bh-card-product-id');
  const idColor = await color(idLabel);
  assert.equal(idColor, await themeColor('--td-text-color-placeholder'));
  assert.notEqual(idColor, normalTitleColor);
  await longTitle.hover();
  assert.equal(await color(longTitle), normalTitleColor);
  assert.equal(await color(idLabel), idColor);
  const border = await card('812065').evaluate(el => getComputedStyle(el).borderTopColor);
  const primary = await form.getByRole('button', { name: '确认新增', exact: true }).evaluate(el => getComputedStyle(el).backgroundColor);
  assert.equal(border, primary);
  const fullNameTip = page.locator('.bh-full-name-tip:visible').getByText(fullTitle.slice('812065 '.length), { exact: true });
  await fullNameTip.waitFor();
  const [labelBox, tipBox] = await Promise.all([longTitle.boundingBox(), fullNameTip.boundingBox()]);
  assert.ok(tipBox.y >= labelBox.y + labelBox.height - 1);
  await page.screenshot({ path: path.join(out, 'editor-01-v26-title.png'), animations: 'disabled' });
  await page.mouse.move(0, 0);
  await fullNameTip.waitFor({ state: 'hidden' });
  await checkDetail(card('812041').locator('.bo-thumb'), '云白岩板伸缩餐桌');
  await checkDetail(card(leg).locator('.ds-card-price'), '可调节金属桌腿', { closeOnMask: true });
  await card('630012').locator('.bo-thumb').click();
  assert.equal(await drawer.count(), 0);
  await member(leg).locator('input').fill('6');
  await member(leg).locator('input').press('Tab');
  assert.deepEqual(await receipt('可调节金属桌腿'), ['可调节金属桌腿', '¥90.00', '6', '¥540.00']);
  await member('812041').locator('.t-input-number button').last().click();
  assert.deepEqual(await receipt('云白岩板伸缩餐桌'), ['云白岩板伸缩餐桌', '¥2,380.00～2,980.00', '2', '¥4,760.00～5,960.00']);
  assert.ok(await noBundlePrice.isVisible());
  assert.equal(await quantityTotal.innerText(), '10');
  await member('630001').locator('.ds-remove').click();
  assert.ok(await noBundlePrice.isVisible());
  await member('630012').locator('.ds-remove').click();
  assert.ok((await amount()).includes('¥5,300.00～6,500.00'));
  const pricedTotal = area('C').locator('.ds-receipt-total .bh-money');
  assert.equal(await color(pricedTotal), brandBlue);
  assert.ok(await pricedTotal.evaluate(el => Number(getComputedStyle(el).fontWeight) >= 600));
  assert.equal(await quantityTotal.innerText(), '8');

  await page.setViewportSize({ width: 1694, height: 860 });
  await open('new');
  assert.equal(await area('A').locator('.ds-picked').count(), 0);
  assert.equal(await stockFilter.isChecked(), true);
  assert.equal(await cornerCard.count(), 0);
  assert.deepEqual(await emptyTotals.allTextContents(), ['-', '-']);
  await capture('editor-01-v26-new.png');
  const submitNew = form.getByRole('button', { name: '确认新增', exact: true });
  const selectedList = area('B').locator('.ds-members');
  const pricePane = await area('C').boundingBox();
  await submitNew.click();
  await checkMemberError(area('B').locator('.ds-empty-drop'), '每套至少包含两款不同商品');
  for (const id of ['812003', '812019']) {
    await card(id).dragTo(area('B'), { targetPosition: { x: 45, y: 52 } });
    await member(id).waitFor();
  }
  await submitNew.click();
  await checkMemberError(selectedList, '组合已存在');
  const [frame, header, lastRow] = await Promise.all(
    [selectedList, selectedList.locator('thead'), member('812019')].map(node => node.boundingBox()));
  assert.ok(Math.abs(header.y - frame.y - 1) <= 1 && Math.abs(lastRow.y + lastRow.height + 1 - frame.y - frame.height) <= 1,
    '重复组合的红框从表头包到最后一行');
  assert.deepEqual(await area('C').boundingBox(), pricePane);
  await area('B').screenshot({ path: path.join(out, 'editor-01-v26-validation.png'), animations: 'disabled' });
  const previousViewport = page.viewportSize();
  await page.setViewportSize({ width: 1320, height: 430 });
  assert.ok(await selectedList.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop > 0 && Math.abs(el.querySelector('thead').getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientTop) < 1;
  }), '可用高度不足时，红框内可滚动，表头固定');
  await checkMemberError(selectedList, '组合已存在');
  await page.setViewportSize(previousViewport);
  for (const id of ['812019', '812003']) await member(id).locator('.ds-remove').click();
  assert.equal(await area('B').getByRole('alert').count(), 0);
  const newQuery = area('A').getByPlaceholder('请输入商品名称/ID');
  const cards = area('A').locator('[data-product]');
  const initialCount = await cards.count();
  await toggleStock();
  assert.equal(await cornerCard.count(), 0);
  await newQuery.fill('5');
  const corner = suggestions.filter({ hasText: '透明防撞护角' });
  await corner.waitFor();
  assert.deepEqual(await suggestedIds(), ['720045']);
  await corner.click();
  assert.equal(await cards.count(), initialCount);
  await search.click();
  assert.equal(await cards.count(), 1);
  assert.ok(await soldOutTag.isVisible());
  const cardBounds = await cornerCard.boundingBox();
  const tagBounds = await soldOutTag.boundingBox();
  assert.ok(Math.abs((cardBounds.x + cardBounds.width - tagBounds.x - tagBounds.width) - (tagBounds.y - cardBounds.y)) < 1,
    '单个售完标签应等距贴近卡片右上角');
  await checkDropFeedback('720045', '透明防撞护角');
  await checkSoldOutMember('1');
  await toggleStock();
  assert.ok(await soldOutTag.isVisible());
  await newQuery.fill('5');
  await suggestions.first().waitFor({ state: 'hidden' });
  assert.equal(await cards.count(), 1, '候选项即时按库存过滤，商品卡片在提交后更新');
  await search.click();
  assert.equal(await area('A').locator('[data-product]').count(), 0);
  await area('A').getByRole('button', { name: '重置', exact: true }).click();
  assert.equal(await stockFilter.isChecked(), true);
  assert.equal(await cornerCard.count(), 0);
  await checkSoldOutMember('1');
  await cornerMember.locator('.ds-remove').click();
  await checkDropFeedback(leg, '可调节金属桌腿');
  await member(leg).waitFor();
  assert.equal(await member(leg).locator('input').inputValue(), '1');
  assert.equal(await quantityTotal.innerText(), '1');
  assert.equal(await card(leg).locator('.ds-picked').innerText(), '已挑选');
  assert.equal(await card(leg).getAttribute('draggable'), 'false');
  await member(leg).locator('.ds-pull').dragTo(area('A'), { sourcePosition: { x: 6, y: 10 }, targetPosition: { x: 30, y: 16 } });
  assert.equal(await member(leg).count(), 0);
  assert.equal(await card(leg).locator('.ds-picked').count(), 0);
  assert.equal(await area('C').locator('tbody tr').filter({ hasText: '可调节金属桌腿' }).count(), 0);
  assert.deepEqual(await emptyTotals.allTextContents(), ['-', '-']);
  await checkDetail(card('812041').locator('.bo-thumb'), '云白岩板伸缩餐桌', { captureOverlay: true, add: true });
  assert.deepEqual(await receipt('云白岩板伸缩餐桌'), ['云白岩板伸缩餐桌', '¥2,380.00～2,980.00', '1', '¥2,380.00～2,980.00']);
  await checkDetail(card(leg).locator('.bo-thumb'), '可调节金属桌腿', { add: true });
  assert.deepEqual(await receipt('可调节金属桌腿'), ['可调节金属桌腿', '¥90.00', '1', '¥90.00']);
  const removeLeg = member(leg).getByRole('button', { name: '移出可调节金属桌腿' });
  assert.equal(await removeLeg.innerText(), '');
  assert.ok(await removeLeg.locator('.t-icon-delete').isVisible());
  assert.equal(await removeLeg.evaluate(el => getComputedStyle(el).color), 'rgb(166, 166, 166)');
  await removeLeg.click();
  assert.equal(await card(leg).locator('.ds-picked').count(), 0);
  await checkDetail(card(leg).locator('.bo-thumb'), '可调节金属桌腿', { add: true });
  const pickedName = member(leg).getByRole('button', { name: '可调节金属桌腿', exact: true });
  const pickedColor = await color(pickedName);
  await pickedName.hover();
  assert.equal(await color(pickedName), pickedColor);
  await checkDropFeedback('810032', '黄铜拉手');
  await card('630012').locator('.bo-name:not(.bh-name-probe)').press('Enter');
  assert.ok(await member('630012').locator('input').isDisabled());
  assert.equal(await member('630012').locator('input').inputValue(), '1');

  await checkReceiptExample();
  await open('8');
  assert.equal(await stockFilter.isChecked(), true);
  assert.equal(await cornerCard.count(), 1, '编辑时默认保留已挑选的售完商品');
  assert.equal(await area('A').locator('.ds-picked').count(), 10);
  assert.equal(await area('B').locator('[data-member]').count(), 10);
  await checkSoldOutMember('4');
  const soldOutPicked = cornerCard.locator('.ds-picked');
  assert.ok(await soldOutTag.isVisible() && await soldOutPicked.isVisible());
  assert.equal(await cornerCard.getAttribute('draggable'), 'false');
  const [stockBox, pickedBox] = await Promise.all([soldOutTag.boundingBox(), soldOutPicked.boundingBox()]);
  assert.ok(Math.abs(stockBox.x + stockBox.width - (pickedBox.x + pickedBox.width)) < 1, '两个标签应右对齐');
  assert.ok(stockBox.y + stockBox.height < pickedBox.y, '已挑选应位于已售完正下方');
  const editQuery = area('A').getByPlaceholder('请输入商品名称/ID');
  await editQuery.fill('720045');
  await suggestions.first().waitFor({ state: 'hidden' });
  await search.click();
  assert.equal(await cards.count(), 1);
  assert.ok(await soldOutPicked.isVisible(), '按 ID 查询能找到当前套装中的售完商品');
  await editQuery.fill('黄铜拉手');
  assert.ok(await cornerCard.isVisible(), '修改关键字后等待查询');
  await search.click();
  assert.equal(await cornerCard.count(), 0);
  assert.ok(await card('810032').isVisible());
  await area('A').getByRole('button', { name: '重置', exact: true }).click();
  assert.ok(await soldOutPicked.isVisible());
  await checkSoldOutMember('4');
  await checkLayout();
  await checkScrolledHeader();
  await cornerMember.scrollIntoViewIfNeeded();
  await capture('editor-01-v26-edit.png');
  await page.setViewportSize({ width: 1320, height: 680 });
  await checkLayout();
  for (const zone of ['A', 'B', 'C']) {
    const scrolled = await area(zone).locator('.ds-scroll').evaluate(el => {
      el.scrollTop = 64;
      return { top: el.scrollTop, bar: getComputedStyle(el).scrollbarWidth };
    });
    assert.ok(scrolled.top > 0 && scrolled.bar === 'none', '区域可无滚动条滚动 ' + zone);
  }
  await checkDetail(member(leg).getByRole('button', { name: '可调节金属桌腿', exact: true }), '可调节金属桌腿');
  await cornerMember.locator('.ds-remove').click();
  assert.equal(await cornerCard.count(), 0, '售完商品移出套装后继续按仅看有货筛选');
  await toggleStock();
  assert.equal(await cornerCard.count(), 0);
  await search.click();
  assert.ok(await soldOutTag.isVisible());
  assert.equal(await soldOutPicked.count(), 0);
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('tr[data-bundle="1"]').getByRole('button', { name: '编辑', exact: true }).click();
  await board.waitFor();
  assert.equal(await area('A').locator('.ds-picked').count(), 3);
  await member('630001').locator('.ds-remove').click();
  await form.getByRole('button', { name: '确认保存', exact: true }).click();
  await checkMemberError(selectedList, '组合已存在');
  await checkDetail(card(leg).locator('.bo-thumb'), '可调节金属桌腿', { add: true });
  assert.equal(await area('B').getByRole('alert').count(), 0);
  assert.equal(await member(leg).locator('input').inputValue(), '1');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('main').getByRole('button', { name: '新增组合套装', exact: true }).click();
  await board.waitFor();
  assert.equal(await area('A').locator('.ds-picked').count(), 0);
  await open('3');
  for (const historicalId of ['812057', '630018']) {
    assert.equal(await card(historicalId).count(), 0);
    assert.ok(await member(historicalId).isVisible());
  }
  assert.deepEqual(await receipt('桌架拆装'), ['桌架拆装', '¥缺价', '1', '-']);
  assert.deepEqual(await receipt('五金桌腿'), ['五金桌腿', '¥缺价', '2', '-']);
  await checkMissingPriceMember('630018', '桌架拆装', 'default');
  await checkMissingPriceMember('720016', '五金桌腿');
  assert.ok((await amount()).includes('无组合价'));
  const serviceQuery = area('A').getByPlaceholder('请输入商品名称/ID');
  await serviceQuery.fill('630');
  const installation = suggestions.filter({ hasText: '上门安装' });
  await installation.waitFor();
  assert.deepEqual(await suggestedIds(), ['630001', '630012']);
  await installation.click();
  assert.equal(await serviceQuery.inputValue(), '上门安装');
  assert.ok(await area('A').locator('.ds-card').count() > 1);
  await search.click();
  assert.equal(await area('A').locator('.ds-card').count(), 1);
  assert.ok(await card('630001').isVisible());
  await page.setViewportSize({ width: 1455, height: 860 });
  await page.goto(source + '?v=01&rev=20&tab=all');
  await checkMissingPriceTip(page.locator('main .bh-missing').first());
  await page.locator('main .bh-member .bh-thumb').first().click();
  await drawer.waitFor();
  assert.equal(await drawer.locator('.detail-price-row button:visible').count(), 0);
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    window.editorTransitions = [];
    document.addEventListener('transitionstart', event => {
      const el = event.target;
      if (event.propertyName !== 'opacity' || !el.matches('.bh-editor-layer')) return;
      const phase = el.classList.contains('ds-editor-leave-active') ? 'close' : 'open';
      const motion = { phase, ms: Math.round(parseFloat(getComputedStyle(el).transitionDuration) * 1000), moving: false };
      window.editorTransitions.push(motion);
      function observeFrame() {
        if (!el.matches('.ds-editor-enter-active, .ds-editor-leave-active')) return;
        const offsetY = node => {
          const transform = getComputedStyle(node).transform;
          return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
        };
        const opacity = Number(getComputedStyle(el).opacity);
        const panelOffset = offsetY(el.querySelector('.ds-dialog'));
        const contentOffset = offsetY(el.querySelector('.ds-workspace'));
        const footerOffset = offsetY(el.querySelector('.ds-dialog > .t-dialog__footer'));
        const intermediate = panelOffset === 0 && contentOffset > 8 && contentOffset < 31
          && Math.abs(contentOffset - footerOffset) < 1;
        motion.moving = opacity > .2 && opacity < 1 && intermediate;
        if (!motion.moving) requestAnimationFrame(observeFrame);
      }
      observeFrame();
    }, true);
  });
  async function waitForTransition(count) {
    await page.waitForFunction(n => window.editorTransitions.length === n, count, { timeout: 4000 });
    await page.locator('.bh-editor-layer:is(.ds-editor-enter-active, .ds-editor-leave-active)').waitFor({ state: 'detached' });
  }
  await page.locator('tr[data-bundle="1"]').getByRole('button', { name: '编辑', exact: true }).click();
  await board.waitFor();
  await waitForTransition(1);
  await checkLayout();
  const chair = member('812019');
  await chair.locator('input').fill('5');
  await checkDetail(chair.getByRole('button', { name: '米白软包餐椅', exact: true }), '米白软包餐椅');
  assert.equal(await chair.locator('input').inputValue(), '5');
  await form.getByRole('button', { name: '取消', exact: true }).click();
  await waitForTransition(2);
  await page.locator('main').getByRole('button', { name: '新增组合套装', exact: true }).click();
  await waitForTransition(3);
  await page.keyboard.press('Escape');
  await waitForTransition(4);
  await page.locator('tr[data-bundle="1"]').getByRole('button', { name: '编辑', exact: true }).click();
  await waitForTransition(5);
  await form.getByRole('button', { name: '确认保存', exact: true }).click();
  await waitForTransition(6);
  await board.waitFor({ state: 'hidden' });
  const cycle = [{ phase: 'open', ms: 360, moving: true }, { phase: 'close', ms: 240, moving: true }];
  assert.deepEqual(await page.evaluate(() => window.editorTransitions), [...cycle, ...cycle, ...cycle]);
  console.log('编辑器交互回归通过，已核对筛选栏同排、点击查询生效、联想、库存筛选及售完标签。');
}
