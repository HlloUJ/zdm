import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile } from 'node:fs/promises';
const compact = process.argv.includes('--compact');
const id = compact ? '20' : process.argv.includes('--airy') ? '19' : '18';
const review = name => fileURLToPath(new URL('../review/' + name, import.meta.url));
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({locale:'zh-CN',deviceScaleFactor:1,reducedMotion:'reduce'});
  await page.context().setOffline(true);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  page.setDefaultTimeout(5000);
  await page.goto(new URL('../review/' + id + '.html', import.meta.url).href);
  await page.locator('.sky .login-form').waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.querySelector('.sky-art img').decode();
  });
  const captures = [[1184,860,id],[1745,860,'wide-'+id],[390,844,'mobile-'+id],[1366,768],[1440,900],[2560,1080],[1024,768],[768,1024],[320,640]];
  assert.equal(await page.locator('.sky.airy').count(), id !== '18' ? 1 : 0);
  let initial;
  for (const [width,height,name] of captures) {
    await page.setViewportSize({width,height});
    const m = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      const r = box('.sky-art img'), f = box('.login-form'), a = box('.sky-art');
      return [document.documentElement.scrollWidth, r.width/r.height, r.top, r.bottom-a.bottom, f.left, f.right, box('button[type=submit]').bottom, r.left+r.width*.47, f.top];
    });
    assert(m[0]<=width && Math.abs(m[1]-1.5)<.001 && m[2]>=-1 && m[3]<=1 && m[4]>=0 && m[5]<=width, JSON.stringify([width,m]));
    if (width>=390) assert(m[6]<=height, JSON.stringify([width,m]));
    if(width/height>1.1 && width>800) assert(m[5]<m[7], '表单遮挡主角');
    if (id !== '18') {
      const headings = await page.locator('.greeting > *').evaluateAll(els => els.map(el => {
        const s = getComputedStyle(el);
        return [s.font, s.letterSpacing, s.color, s.fontSize];
      }));
      assert.equal(headings.length, 2);
      assert.deepEqual(headings[0], headings[1]);
      if (width > 800 && width/height > 1.1) {
        assert.equal(headings[0][3], '36px');
        const brand = await page.locator('.wordmark').evaluate(el => {
          const style = getComputedStyle(el);
          return [el.innerText, el.offsetWidth, el.offsetHeight, style.backgroundImage, style.transform, el.scrollWidth];
        });
        assert.deepEqual(brand, ['装点猫', 83, 30, 'none', 'none', 83]);
        const lampLeft = await page.locator('.sky-art img').evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.left + r.width * .43;
        });
        assert(lampLeft > m[5], '台灯遮挡表单');
      }
    }
    if (compact) {
      const geometry = () => page.evaluate(() =>
        ['.signature', '.entry', '.sky-art img'].map(selector => {
          const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
          return { x, y, width, height };
        }));
      const revised = await geometry();
      await page.keyboard.press('ArrowLeft');
      await page.locator('.airy:not(.compact)').waitFor();
      const original = await geometry();
      if (name) {
        const baseline = review(name.replace('20', '19') + '.png');
        assert((await page.screenshot({fullPage:true})).equals(await readFile(baseline)), '19 号原稿变化');
      }
      for (let i=0; i<3; i++) {
        const a=original[i], b=revised[i];
        assert.deepEqual([a.y,a.width,a.height], [b.y,b.width,b.height]);
        if (width === 1745) assert(Math.abs(b.x-a.x-[40,40,-100][i]) < .1);
        if (width <= 1184) assert.equal(b.x,a.x);
      }
      await page.keyboard.press('ArrowRight');
      await page.locator('.airy.compact').waitFor();
      assert.deepEqual(await geometry(),revised);
    }
    if(name) {
      const path = review((compact && width !== 1745 ? name.replace('20','19') : name)+'.png');
      const bytes = await page.screenshot({fullPage:true});
      if (compact && width === 1745 && process.argv.includes('--capture')) {
        await writeFile(path, bytes, {flag:'wx'});
      }
      assert(bytes.equals(await readFile(path)), name + ' 与已保存的设计稿不一致');
      if(name===id) initial=bytes;
    }
    console.log(width,height,'通过');
  }
  await page.setViewportSize({width:1184,height:860});
  assert((await page.screenshot()).equals(initial));
  const login = page.getByRole('button',{name:'登录',exact:true});
  await login.click();
  await page.getByText('请输入手机号',{exact:true}).first().waitFor();
  await page.locator('input').first().fill('13800000000');
  await page.getByText('获取验证码',{exact:true}).click();
  await page.getByText(/^(59|60)s$/).waitFor();
  const code = page.locator('input').nth(1);
  await code.fill('123');
  await login.click();
  await page.getByText('请输入6位数字验证码').waitFor();
  await code.fill('123456');
  await page.getByText('记住账号').click();
  assert(await page.locator('input[type=checkbox]').isChecked());
  await login.click();
  await page.getByText(/模拟登录成功/).waitFor();
  assert.deepEqual(errors,[]);
  console.log(id, '离线模拟交互通过',browser.version());
} finally {await browser.close();}
