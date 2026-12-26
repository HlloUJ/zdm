import assert from 'node:assert/strict';
import { offlinePage, settle } from './render-context.mjs';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
const url = path => new URL('review/'+path,import.meta.url);
const {browser,page} = await offlinePage();
const issues = new Set();
page.on('request', request=>{if(/^https?:/.test(request.url())) issues.add(request.url());});
page.on('pageerror',error=>issues.add(error.message));
page.on('console',m=>{if(m.type()==='error') issues.add(m.text().slice(0,240));});
const drawer = page.locator('.t-drawer--open');
const dialog = page.locator('.t-dialog:visible');
const links = page.locator('.pricing-records [data-detail]');
const open = async(path)=>{await page.goto(url(path).href);await links.first().waitFor();await settle(page);};
try {
  await page.goto(url('index.html').href);
  const matrix=[], differences=[];
  for(const plan of [1,2,3,4,5]) for(const kind of ['finished','slab']) for(const view of ['list','detail']){
    const stem='0'+plan+'-'+kind+'-'+view+'.png';
    for(const [key,value] of Object.entries({plan,kind,view})) await page.locator('[data-'+key+'="'+value+'"]').click();
    await page.waitForFunction(name=>document.querySelector('#shot').src.endsWith(name),stem);
    const dimensions=await page.locator('#shot').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});
    assert.deepEqual(dimensions,[3360,1960]);
    const target=await page.locator('#live').getAttribute('href');
    assert.equal(target,'preview.html?plan='+plan+'&kind='+kind+'&view='+view);
    if(view==='detail')matrix.push({target,stem,kind,plan});
  }
  console.log('图册 20 张原图和预览链接均对应');
  for(const {target,stem,kind,plan} of matrix){
    await open(target);
    await dialog.locator('.comparison').waitFor();
    await settle(page);
    const snapshot = await page.screenshot({animations:'disabled'});
    const matched=snapshot.equals(await readFile(url(stem)));
    console.log(stem,matched?'与详情直达一致':'直达显示有差异');
    if (!matched) {
      const reference = await readFile(url(stem));
      console.log('差异像素及范围',await page.evaluate(async images=>{
        const [a,b] = await Promise.all(images.map(async data=>{
          const im = new Image();
          im.src='data:image/png;base64,'+data;
          await im.decode();
          const canvas=document.createElement('canvas');
          canvas.width=im.width;canvas.height=im.height;
          const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0);
          return ctx.getImageData(0,0,im.width,im.height).data;
        }));
        let x0=3360,x1=0,y0=1960,y1=0,n=0;
        for(let p=0;p<a.length;p+=4) if(a[p]!==b[p] || a[p+1]!==b[p+1] || a[p+2]!==b[p+2]){
          const x=p/4%3360,y=Math.floor(p/4/3360);
          x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);n++;
        }
        return {n,x0,y0,x1,y1,active:document.activeElement?.className};
      },[reference.toString('base64'),snapshot.toString('base64')]));
      await page.screenshot({path:fileURLToPath(new URL('direct-check.png',import.meta.url)),animations:'disabled'});
    }
    if (!matched) differences.push(stem);
    const body=await dialog.innerText();
    assert.ok(body.includes(kind==='slab'?'YDJ-281-18':'830162'));
    assert.ok(body.includes(kind==='slab'?'8,576.00':'5,760.00'));
    assert.ok(body.includes(kind==='slab'?'2,680.00':'1,800.00'));
    assert.equal(await dialog.locator('.amount-set.changed').count(),kind==='slab'?3:plan===5?2:6);
    const isChecked = async()=>dialog.getByRole('checkbox').isChecked();
    const original=await isChecked();
    await dialog.getByText('仅看变更',{exact:true}).click();
    assert.equal(await isChecked(),!original);
    if(plan===5 && kind==='finished'){
      await dialog.locator('.choice').nth(1).click();
      assert.ok((await dialog.innerText()).includes('2,800.00'));
    }
  }
  for(const [kind,key] of [['finished','830161'],['slab','ydj-281-18'],['accessory','830162']]){
    await page.setViewportSize({width:1366,height:768});
    await open('preview.html?plan=1&kind='+kind);
    const keyword = drawer.locator('[data-query-search-scope] input, input[data-query-search-scope]').first();
    await drawer.locator('.zdm-admin-pagination').getByText('2',{exact:true}).click();
    assert.equal(await links.count(),6);
    await keyword.fill(key);
    await drawer.getByRole('button',{name:'查询'}).click();
    assert.equal(await links.count(),1);
    await links.first().click();
    await dialog.waitFor();
    await settle(page);
    assert.ok((await dialog.innerText()).includes(key.toUpperCase()));
    assert.ok((await dialog.boundingBox()).y>=0);
    await dialog.locator('.t-dialog__footer button').last().click();
    await dialog.waitFor({state:'hidden'});
    assert.equal(await keyword.inputValue(),key);
    await keyword.fill('无匹配样例');
    await keyword.press('Enter');
    await drawer.getByText('暂无符合条件的操作日志').waitFor();
    await drawer.getByRole('button',{name:'重置'}).click();
    assert.equal(await links.count(),10);
    await page.keyboard.press('Escape');
    await drawer.waitFor({state:'hidden'});
    await page.locator('[data-open-log]').click();
    await drawer.waitFor();
    assert.equal(await links.count(),10);
    console.log(kind,'1366×768 搜索、翻页、详情、空结果、重置、重新进入通过');
  }
  assert.deepEqual([...issues],[]);
  assert.deepEqual(differences,[]);
} finally {await browser.close();}
