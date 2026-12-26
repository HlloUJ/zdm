import round from '../selection-grid/assets/04.jpg';
import coffee from '../selection-grid/assets/01.jpg';
import basin from '../selection-grid/assets/02.jpg';
import black from '../selection-grid/assets/05.jpg';
import table from '../selection-grid/assets/14.jpg';
import island from '../selection-grid/assets/15.jpg';
import grey from '../selection-grid/assets/13.jpg';
import green from '../selection-grid/assets/16.jpg';
import stone from './assets/stone-atlas.png';

export type Kind = 'finished' | 'slab' | 'accessory';
export const modules = { finished: '成品现货', slab: '大板', accessory: '配件' };
export const levels = ['指导价', 'A级门店', 'B级门店', 'C级门店', 'D级门店'];
export const yuan = (value: number) => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export type Price = { rate: number; amount: number; source: 'auto' | 'manual' } | null;
export type Item = {
  label: string; ref: string; specId?: string; cost: number; before: Price[]; after: Price[]; indices: number[];
};
export type RecordRow = {
  id: number | string; name: string; productId: string; photo: string; tile: number;
  kind: Kind; when: string; user: string; action: string; batch?: string;
  items: Item[]; count: number; fields: number[]; summary: string; note: string;
};
const finished = [
  ['洞石长餐桌', table, 1800], ['白金纹圆桌', round, 1580], ['意大利绿中岛台', green, 2860],
  ['云雾灰椭圆餐桌', grey, 1750], ['白金纹中岛台', island, 3180], ['深啡网圆茶几', coffee, 780],
  ['卡拉拉白台上盆', basin, 880], ['黑白根餐桌', black, 1950],
] as const;
const slabs = [
  ['鱼肚金大板','YDJ','3200 × 1680 × 18',2680], ['意大利绿大板','YDL','3050 × 1750 × 20',3260],
  ['云朵拉灰大板','YDLH','2980 × 1620 × 18',1560], ['罗马洞石大板','LM','2820 × 1570 × 20',1950],
  ['黑白根大板','HBG','2920 × 1800 × 18',1280], ['冰川玉大板','BCY','2760 × 1450 × 16',3480],
  ['深啡网大板','SFW','2880 × 1600 × 18',1430], ['卡拉拉白大板','KLL','3100 × 1700 × 20',2280],
] as const;
const parts = ['黄铜拉手', '嵌入式拉手', '不锈钢桌脚', '柜门铰链', '石材托架', '静音滑轨', '台盆下水器', '金属支架'];
const times = ['10:28:36','10:16:42','09:53:18','09:42:05','09:26:52','18:36:27','17:52:41','16:35:09','15:21:30','14:06:55','11:28:08','10:45:13','09:20:36','18:52:19','15:28:12','10:15:46'];
const rates = [3, 1.3, 1.5, 1.7, 1.9];
const names = ['赵云','林晓','陈妍','周明远'];
function sampleItem(kind: Kind, i: number, k: number, action: string, p: number): Item {
  const slab = kind === 'slab';
  const id = 830162 - i * 4 - k;
  const cost = slab ? slabs[p][3] : kind === 'accessory' ? 36 + 6 * k + p * 2 : finished[p][2] + k * 200;
  const sizes = ['1600 × 800','1800 × 900','2000 × 1000'];
  const size = kind === 'accessory' ? ['哑光黑','拉丝银','黄铜色'][k] :
    p === 1 || p === 5 ? 'Ø ' + (p === 1 ? 1200 + k*150 : 800 + k*100) : p === 6 ? '560 × 380' :
    p === 2 || p === 4 ? ['2000 × 900', '2200 × 900','2400 × 1000'][k] : sizes[k];
  const label = slab ? slabs[p][1] + '-' + (281 - i) + '-18' : size + (kind === 'accessory' ? '' : ' mm');
  const ref = slab ? slabs[p][2] + ' mm' : '规格ID ' + id;
  const price = (rate: number, manual = false): Price => ({
    rate, amount: Math.round(cost * rate * 100) / 100, source: manual ? 'manual' : 'auto'
  });
  const before = rates.map(v => price(v));
  const after = before.slice();
  const indices = slab && i===1 ? [0,1,2] : !i ? (slab ? [0,1,2] : [[0,1],[1,2],[0,2]][k]) :
    [[0,1],[2],[0],[1,2,3],[0],[0],[0,1,2,3,4],[1],[1,4],[0,2]][i % 10];
  for (const index of indices) {
    if (action === '配置联动') {
      before[index] = price(rates[index] - 0.1);
    } else if (i % 10 === 5) {
      after[index] = price(rates[index], true);
    } else if (i % 10 === 6 || i % 10 === 3) {
      before[index] = null;
      after[index] = price(rates[index], false);
    } else {
      const delta = ((i === 0 || (slab && i === 1)) && index === 2) || (i % 10 === 1 && !(slab && i === 1)) ? -0.05 : index === 0 ? 0.2 : 0.1;
      after[index] = price(Number((rates[index] + delta).toFixed(2)), true);
    }
  }
  return { label, ref, specId: slab ? undefined : String(id), cost, before, after, indices };
}
export function records(kind: Kind): RecordRow[] {
  const slab = kind === 'slab';
  return times.map((time,i) => {
    const p = i % 8;
    const batch = slab && [0,1,8,12].includes(i);
    const action = batch ? '批量定价' : [2,7,10,14].includes(i) ? '配置联动' : '定价';
    const items = Array.from({ length: slab ? 1 : [3,1,2,1,2,1,1,3][p] }, (_,k) => sampleItem(kind, i, k, action, p));
    const fields = levels.map((_,j) => j).filter(j => items.some(item => item.indices.includes(j)));
    const count = items.reduce((n,item) => n + item.indices.length, 0);
    const day = i < 5 ? '26' : i < 13 ? '25' : '24';
    const date = '2026-12-' + day;
    const note = i % 10 === 5 ? '金额与系数未变' : fields.length === 5 ? '指导价及全部门店级别' : fields.map(j=>levels[j]).join('、');
    const target = slab ? '' : items.length + ' 个规格的 ';
    const change = [3,6].includes(i % 10) ? '补齐' : action === '配置联动' ? '同步' : '调整';
    const summary = i % 10 === 5 ? '指导价由跟随配置改为手工价格' :
      change + ' ' + target + count + ' 项价格';
    const name = slab ? slabs[p][0] : kind === 'accessory' ? parts[p] : finished[p][0];
    return {
      id:i+1, kind, productId:String((slab ? 106218 : kind === 'accessory' ? 291274 : 190047)-i),
      name, photo:slab ? stone : kind === 'accessory' ? '' : finished[p][1], tile:p,
      items, fields, count, summary, note, action, user:names[slab && i===1 ? 0 : [0,1,2,0,3,1,3,2][p]], when:date + ' ' + (slab && i===1 ? times[0] : time),
      batch:batch ? 'DJ' + date.replaceAll('-','') + '00' + (i < 2 ? 3 : i === 8 ? 2 : 1) : undefined
    };
  });
}

// A single save can touch several items. Scope the row before searching or paginating.
export function itemRecords(kind: Kind): RecordRow[] {
  return records(kind).flatMap(row => row.items.flatMap(item => {
    const fields = levels.map((_, i) => i).filter(i => {
      const prev = item.before[i], next = item.after[i];
      return prev?.amount !== next?.amount || prev?.rate !== next?.rate || prev?.source !== next?.source;
    });
    if (!fields.length) return [];
    const summary = fields.map(i => {
      const prev = item.before[i], next = item.after[i];
      if (prev?.amount === next?.amount && prev?.rate === next?.rate) return levels[i] + '来源';
      return levels[i];
    }).join('、');
    return [{
      ...row, id: row.id + '-' + (item.specId ?? row.productId), items: [{ ...item, indices: fields }],
      fields, count: fields.length, summary, note: '',
    }];
  }));
}
