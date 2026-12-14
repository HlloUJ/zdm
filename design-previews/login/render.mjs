import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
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
  const names = ['日光客厅','毛绒橱窗','万家灯火','蓝黄海报','探头小猫','陶瓷小猫','像素海岸','水墨石桥','街头贴纸','家居蓝图'];
  const remarks = ['让猫咪走进家居场景，表单独占右侧。','用立体材质强化角色，保留原来的左侧操作区。','窗外是夜色，灯光和家具围绕居中的登录框。','保留原版卡通造型，用拱形和棋盘格做品牌海报。','猫爪搭在输入框上，聚焦时小猫会歪头。','把猫咪做成茶几摆件，左侧墙面留给表单。','把登录区放在横向的像素街景下方。','竖排题字与猫爪朱印呼应远山和小桥。','原版猫咪放大成贴纸，配上网点和撕纸边。','用制图标题栏收纳表单，与室内轴测图呼应。'];
  const number = i => String(i).padStart(2, '0');
  for(const [width,height] of [[1184,860],[1440,900],[390,844],[320,640]]) {
    await page.setViewportSize({ width, height });
    for(let i=1;i<=names.length;i++){
      await page.evaluate(n=>{location.hash=String(n)},i);
      await page.waitForSelector('main.'+['day','toy','night','print','peek','loft','pixel','ink','press','plan'][i-1]);
      await settle();
      const metrics = await page.evaluate(()=>{
        const rect = s => document.querySelector(s).getBoundingClientRect();
        const e = rect('.entry'), f=rect('.login-form'), last=rect('button[type=submit]');
        return [document.querySelector('main').className, document.documentElement.scrollWidth, Math.round(e.x), Math.round(e.y), Math.round(f.width), Math.round(last.bottom), getComputedStyle(document.querySelector('h1')).fontSize];
      });
      console.log(width, metrics.join(' '));
      if(metrics[1]>width || metrics[4]<200 || metrics[2]<0 || (width>=390 && metrics[5]>height)) failures.push(metrics.join(' '));
      if(width === 1184 || width === 390) await page.screenshot({ path: 'review/'+(width===390?'mobile-':'')+number(i)+'.png',fullPage:true });
    }
  }
  const cards=names.map((name,i)=>'<a href="preview.html#'+(i+1)+'"><img src="'+number(i+1)+'.png" alt="方案 '+(i+1)+'"><h2>'+number(i+1)+'　'+name+'</h2><p>'+remarks[i]+'</p></a>');
  const index='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>装点猫 · 登录页十版对比</title><style>body{background:#f6f7fa;color:#183451;font:15px/1.65 -apple-system,BlinkMacSystemFont,sans-serif;margin:30px auto;width:94%;max-width:1580px}section{display:flex;flex-wrap:wrap;justify-content:center;gap:24px;margin:24px auto}a{width:calc((100% - 48px)/3);color:inherit;text-decoration:none}@media(max-width:1200px){a{width:calc(50% - 12px)}}@media(max-width:780px){a{width:100%}}a:hover{color:#0052d9}img{width:100%;border-radius:9px;display:block;box-shadow:0 6px 20px #143c6410}h1,h2,p{margin:0}h1{font-size:26px}body>p,h1{text-align:center}h2{font-size:18px;margin-top:8px}p{color:#53667b;font-size:14px}</style><h1>装点猫管理后台 · 登录页</h1><p>点击画面试用，左右方向键切换，Esc 返回。仅模拟登录，不发送短信，请使用虚构号码。</p><main><section id="new">'+cards.slice(5).join('')+'</section><section>'+cards.slice(0,5).join('')+'</section></main></html>';
  await writeFile('review/index.html',index);
  await page.setViewportSize({ width:1184, height:860 });
  await page.goto(new URL('./review/index.html',import.meta.url).href);
  await page.setViewportSize({width:1440,height:800});
  await settle();
  await page.locator('#new').screenshot({ path: 'review/overview-06-10.png' });
  await page.setViewportSize({width:1184,height:860});
  assert.equal(await page.locator('main a').first().getAttribute('href'), 'preview.html#6');
  await page.locator('a[href="preview.html#1"]').click();
  await page.waitForSelector('input',{timeout:5000});
  page.setDefaultTimeout(3000);
  for(let i=1;i<=names.length;i++){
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
  await page.waitForURL('**/preview.html#10');
  await page.waitForSelector('main.plan');
  await page.keyboard.press('Escape');
  await page.waitForURL('**/index.html');
  assert.equal(await page.locator('main a').count(),names.length);
  assert.deepEqual(failures,[]);
  console.log('浏览器',browser.version());
} finally {await browser.close();}
