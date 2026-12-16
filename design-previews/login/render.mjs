import { versions } from './versions.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
const url = new URL('./review/preview.html', import.meta.url).href;
const browser = await chromium.launch({headless:true});
const failures = [];
try {
  const page = await browser.newPage({ viewport:{ width:1184, height:860 }, deviceScaleFactor:1, locale:'zh-CN', reducedMotion:'reduce' });
  await page.context().setOffline(true);
  page.on('pageerror', error => failures.push(error.message));
  page.on('request', request => { if (request.url().startsWith('http')) failures.push(request.url()); });
  await page.goto(url + '#1');
  await page.waitForSelector('.entry input', { timeout: 5000 }).catch(err => { throw new Error(failures.join('\n') || err.message); });
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode()));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  // 17 的批注版以修改正式组件前单独保存的设计稿为准，渲染脚本只读。
  const reference = await readFile(new URL('./review/17-revised.png', import.meta.url));
  const checkStone = async () => {
    const subtitle = page.locator('.stone .greeting h2');
    assert.equal(await subtitle.innerText(), '装点猫管理后台');
    assert.equal(await subtitle.evaluate(el => getComputedStyle(el).fontSize), '14px');
    const logo = await page.locator('.stone .wordmark').boundingBox();
    const {width, height} = page.viewportSize();
    if (width > 800 && width / height > 1.1) assert.deepEqual([logo.width, logo.height], [83, 30]);
    const frame = await page.locator('.stone .room-photo').evaluate(img => {
      const r = img.getBoundingClientRect();
      const box = img.parentElement.getBoundingClientRect();
      const ratio = img.naturalWidth / img.naturalHeight;
      const coveredHeight = Math.max(r.width / ratio, r.height);
      const coveredWidth = Math.max(r.height * ratio, r.width);
      const wall = img.previousElementSibling.getBoundingClientRect();
      return {
        heightLost: coveredHeight - r.height,
        widthLost: (coveredWidth-r.width) / coveredWidth,
        bottomGap: box.bottom - r.bottom,
        rightGap: box.right - r.right,
        scarfLeft: r.left > 1 ? wall.left : r.left,
      };
    });
    assert(frame.heightLost < 1 && frame.widthLost <= 1 - 1184 / 1290 + .001 &&
      Math.abs(frame.bottomGap) < 1 && Math.abs(frame.rightGap) < 1 && Math.abs(frame.scarfLeft) < 1,
      JSON.stringify([page.viewportSize(),frame]));
  };
  const number = i => String(i).padStart(2, '0');
  for(const [width,height] of [[1184,860],[1440,900],[390,844],[320,640],[768,1024],[1920,1080],[2560,1080]]) {
    await page.setViewportSize({ width, height });
    for(let i=width>=1920?16:width===768?11:1;i<=versions.length;i++){
      await page.evaluate(n=>{location.hash=String(n)},i);
      await page.waitForSelector('main.'+versions[i-1].id);
      await settle();
      const metrics = await page.evaluate(()=>{
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const e = rect('.entry'), f=rect('.login-form'), last=rect('button[type=submit]');
        return [document.querySelector('main').className, document.documentElement.scrollWidth, Math.round(e.x), Math.round(e.y), Math.round(f.width), Math.round(last.bottom), getComputedStyle(document.querySelector('h1')).fontSize];
      });
      console.log(width, metrics.join(' '));
      if(metrics[1]>width || metrics[4]<200 || metrics[2]<0 || (width>=390 && metrics[5]>height)) failures.push(metrics.join(' '));
      if (i >= 16) {
        const photo = page.locator('.room-photo');
        assert(await photo.evaluate(img => img.naturalWidth > 0 && img.getBoundingClientRect().height > 0));
        if (i===17) await checkStone();
        if (width===1920) await page.screenshot({ path: 'review/wide-'+i+'.png',fullPage:true });
      }
      if (i===17 && width===1184) continue;
      if(width === 1184 || width === 390) await page.screenshot({ path: 'review/'+(width===390?'mobile-':'')+number(i)+'.png',fullPage:true });
    }
  }
  const cards=versions.map(({name,remark},i)=>'<a href="preview.html#'+(i+1)+'"><img src="'+number(i+1)+(i===16?'-revised':'')+'.png" alt="方案 '+(i+1)+'"><h2>'+number(i+1)+'　'+name+'</h2><p>'+remark+'</p></a>');
  const index='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>装点猫 · 登录页十七版对比</title><style>body{background:#f6f7fa;color:#183451;font:15px/1.65 -apple-system,BlinkMacSystemFont,sans-serif;margin:30px auto;width:94%;max-width:1580px}section{display:flex;flex-wrap:wrap;justify-content:center;gap:24px;margin:24px auto}a{width:calc((100% - 48px)/3);color:inherit;text-decoration:none}@media(max-width:1200px){a{width:calc(50% - 12px)}}@media(max-width:780px){a{width:100%}}@media(min-width:781px){#focus a{width:calc(50% - 12px)}}a:hover{color:#0052d9}img{width:100%;border-radius:9px;display:block;box-shadow:0 6px 20px #143c6410}h1,h2,p{margin:0}h1{font-size:26px}body>p,h1{text-align:center}h2{font-size:18px;margin-top:8px}p{color:#53667b;font-size:14px}</style><h1>装点猫管理后台 · 登录页</h1><p>点击画面试用，左右方向键切换，Esc 返回。仅模拟登录，不发送短信，请使用虚构号码。</p><main><section id="focus">'+cards[16]+cards[15]+'</section><section id="new">'+cards.slice(10,15).join('')+'</section><section>'+cards.slice(5,10).join('')+'</section><section>'+cards.slice(0,5).join('')+'</section></main></html>';
  await writeFile('review/index.html',index);
  await page.setViewportSize({ width:1184, height:860 });
  await page.goto(new URL('./review/index.html',import.meta.url).href);
  await page.setViewportSize({width:1440,height:800});
  await settle();
  await page.locator('#focus').screenshot({ path: 'review/overview-16-17.png' });
  await page.setViewportSize({width:1184,height:860});
  assert.equal(await page.locator('main a').first().getAttribute('href'), 'preview.html#17');
  await page.locator('a[href="preview.html#1"]').click();
  await page.waitForSelector('input',{timeout:5000});
  page.setDefaultTimeout(3000);
  for(let i=1;i<=versions.length;i++){
    try {
      await settle();
      assert(page.url().endsWith('#'+i));
      await page.getByText('登录',{exact:true}).click();
      await page.getByText('请输入手机号',{exact:true}).first().waitFor();
      const phone=page.locator('input').first();
      await phone.fill('1234');
      await page.getByText('获取验证码',{exact:true}).click();
      await page.getByText('请输入正确的11位手机号',{exact:true}).waitFor();
      await phone.fill('13800000000');
      await page.getByText('获取验证码',{exact:true}).click();
      await page.getByText(/^(59|60)s$/).waitFor();
      await page.locator('input').nth(1).fill('123');
      await page.getByText('登录',{exact:true}).click();
      await page.getByText('请输入6位数字验证码',{exact:true}).waitFor();
      await page.locator('input').nth(1).fill('123456');
      await page.getByText('记住账号').click();
      assert(await page.locator('input[type=checkbox]').isChecked());
      await page.getByText('登录',{exact:true}).click();
      await page.getByText(/模拟登录成功/).waitFor();
      console.log('交互通过',i);
    } catch(e){ failures.push(i+' '+e.message.slice(0,320)); }
    await page.locator('h1').click();
    await page.keyboard.press('ArrowRight');
  }
  await page.waitForURL('**/preview.html#1');
  await page.keyboard.press('ArrowLeft');
  await page.waitForURL('**/preview.html#'+versions.length);
  await page.waitForSelector('main.'+versions.at(-1).id);
  await page.keyboard.press('Escape');
  await page.waitForURL('**/index.html');
  assert.equal(await page.locator('main a').count(),versions.length);
  await page.locator('main a').first().click();
  await page.waitForSelector('main.stone');
  await settle();
  assert((await page.screenshot()).equals(reference), '从对比页点击试用后，17 与批注版定稿不一致');
  for (const [width, height] of [[1024,768],[1366,768],[1440,800],[1745,860],[1920,1080],[2560,1080],[390,844]]) {
    await page.setViewportSize({width,height});
    await settle();
    await checkStone();
  }
  assert.deepEqual(failures,[]);
  console.log('浏览器',browser.version());
} finally {await browser.close();}
