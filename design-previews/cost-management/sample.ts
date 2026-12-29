import stone from '../pricing-logs/assets/stone-atlas.png';
import parts from '../bundle-home/assets/accessory-catalog.jpg';
const assets = import.meta.glob<string>('../selection-grid/assets/{01,02,04,10,13,14,15,16}.jpg', { eager: true, import: 'default' });

export const kinds = { finished: '成品现货', accessory: '配件', slab: '大板' } as const;
export type Kind = keyof typeof kinds;
export const plans = ['逐行明细', '同款合并', '规格横排', '双列图文', '左选右填'];
export type Item = {
  kind: Kind; key: string; group: string; name: string; productId: string;
  reference: string; spec: string; code: string; photo: string; tile: number;
  actor: string; time: string; saved: string; value: string;
};
export type Group = { item: Item; rows: Item[] };
type Sample = [name: string, image: number, labels: string[], amount: number, step: number];
const finished: Sample[] = [
  ['米色洞石长餐桌',14,['1600 × 800 mm','1800 × 900 mm','2000 × 1000 mm'],1850,230],
  ['意大利绿中岛台',16,['2200 × 900 mm','2400 × 1000 mm'],3280,410],
  ['奶油白金纹圆餐桌',4,['直径 1200 mm','直径 1350 mm','直径 1500 mm'],1590,175],
  ['米色洞石一体盆浴室柜',2,['单盆 · 900 × 500 mm','单盆 · 1200 × 550 mm'],1120.50,195.5],
  ['深灰石材椭圆餐桌',13,['1500 × 850 mm','1800 × 900 mm','2000 × 980 mm'],1680,160],
  ['焦糖色皮革餐椅',10,['标准款 · 460 mm','加宽款 · 500 mm'],520,68],
  ['白金纹瀑布边岛台',15,['2100 × 900 mm','2300 × 950 mm','2500 × 1000 mm'],3060,225],
  ['深啡网圆茶几',1,['直径 720 mm','直径 900 mm'],680,150],
];
const accessories: Sample[] = [
  ['拉丝黄铜柜门拉手',1,['孔距 96 mm','孔距 128 mm','孔距 160 mm'],16.5,3.5],
  ['哑黑方管桌脚',0,['高度 680 mm','高度 720 mm'],85,12],
  ['不锈钢可调支撑脚',2,['短款 · 150 mm','中款 · 300 mm','长款 · 700 mm'],36,18],
  ['透明防刮椅脚套',4,['圆形 · 22 mm','圆形 · 28 mm'],1.2,0.8],
  ['防滑橡胶垫',5,['直径 30 mm','直径 40 mm','直径 50 mm'],1.8,1.2],
  ['藤编圆形餐垫',3,['直径 300 mm','直径 380 mm'],12.5,6],
  ['桌架安装螺丝套装',7,['M6 × 16 mm','M6 × 20 mm','M8 × 25 mm'],3.8,1.3],
  ['羊毛毡家具脚垫',8,['直径 40 mm','直径 60 mm'],2.1,1.1],
];
const slabs = [
  ['鱼肚金大板','YDJ',3200,1680,18,2650],['意大利绿大板','YDL',3050,1750,20,3240],
  ['云朵拉灰大板','YDLH',2980,1620,18,1630],['罗马洞石大板','LMDS',2820,1570,20,1980],
  ['黑白根大板','HBG',2920,1800,18,1350],['冰川玉大板','BCY',2760,1450,16,3420],
  ['深啡网大板','SFW',2880,1600,18,1480],['卡拉拉白大板','KLL',3100,1700,20,2380],
] as const;

export function samples(kind: Kind): Item[] {
  const rows: Item[] = [];
  const slab = kind === 'slab';
  const part = kind === 'accessory';
  const base = slab ? 601092 : part ? 321084 : 100086;
  for (let g = 0; g < 8; g++) {
    const [title, image, specs, start, step] = (part ? accessories : finished)[g];
    const [slabName, prefix, w, h, thick, slabCost] = slabs[g];
    const group = slab ? prefix + '-' + (2528 - g) : String(base - g);
    const photo = slab ? stone : part ? parts : assets['../selection-grid/assets/' + String(image).padStart(2, '0') + '.jpg'];
    for (let s = 0; s < specs.length; s++) {
      const n = rows.length;
      const productId = slab ? String(base - n) : group;
      const code = slab ? group + '-0' + (s + 1) : String((part ? 742182 : 861207) - n);
      const unitCost = slab ? slabCost + s * 40 : start + s * step;
      const saved = [1,4,7,11,13,18].includes(n) ? '' : (n === 8 ? 0 : unitCost).toFixed(2);
      const dims = [w - 10 * s, h - (s % 2) * 10, thick].join(' × ') + ' mm';
      rows.push({
        kind, group, key: kind + '-' + code, productId, code, name: slab ? slabName : title,
        reference: slab ? '荒料编号 ' + group : '商品ID ' + productId,
        spec: slab ? dims : specs[s], photo, tile: slab ? g : part ? image : -1,
        actor: saved ? ['林晓','陈琳','林晓','王一凡'][g % 4] : '',
        time: saved ? '2026-12-' + (26 - Math.floor(g / 2)) + ' ' + (g % 2 ? '10' : '16') + ':' + (52 - 3*s - g) : '',
        value: saved, saved,
      });
    }
  }
  return rows;
}
export function grouped(rows: Item[]): Group[] {
  const list: Group[] = [];
  for (const item of rows) {
    if (list.at(-1)?.item.group !== item.group) list.push({ item, rows: [] });
    list.at(-1)!.rows.push(item);
  }
  return list;
}
export const labelOf = (item: Item) => item.kind === 'slab' ? item.code : '规格ID ' + item.code;
export const formatTime = (item: Item) => item.time ? item.time.substring(5) : '—';
