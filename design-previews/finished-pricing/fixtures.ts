import gold from '../selection-grid/assets/06.jpg';
import black from '../selection-grid/assets/05.jpg';
import cross from '../selection-grid/assets/08.jpg';
import { guideAmount } from '@/utils/guidePrice';
import { supplyRate } from '@/utils/supplyPrice';

export const product = {
  name: '意式轻奢天然大理石餐桌', id: '100086', category: '家具 / 餐厅家具 / 餐桌',
  material: '天然大理石', finish: '镜面抛光', thickness: '20 mm', supplier: '云石家居',
};
export const styles = [
  { id: 0, name: '香槟金 U 形', image: gold, color: '香槟金', shape: 'U 形' },
  { id: 1, name: '哑黑梯形', image: black, color: '哑黑', shape: '梯形' },
  { id: 2, name: '黑色交叉', image: cross, color: '黑色', shape: '交叉' },
];
export const sizes = ['1400 × 800', '1600 × 800', '1800 × 900', '2000 × 900'];
export const levels = [
  { key: 'guide', label: '指导价', factor: 3 },
  { key: 'a', label: 'A级门店', factor: 1.3 },
  { key: 'b', label: 'B级门店', factor: 1.5 },
] as const;
export type Level = typeof levels[number];
export type Price = { amount: string; rate: string; source: 'auto' | 'manual' };
export type Spec = {
  id: number; style: typeof styles[number]; size: string; cost: number; quantity: number;
  prices: Record<Level['key'], Price>; pending: boolean;
};
export const money = (value: number | string) => value === '' ? '—' :
  Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const unfilled = (row: Spec) => levels.some(l => !row.prices[l.key].amount);
export function updatePrice(row: Spec, level: Level, field: 'amount' | 'rate', value: string) {
  const price = row.prices[level.key];
  price[field] = value;
  price.source = 'manual';
  if (field === 'amount') price.rate = value ? supplyRate(Number(value), row.cost) : '';
  else price.amount = value ? guideAmount(row.cost, Number(value)).toFixed(2) : '';
}
export function automatic(row: Spec, level: Level) {
  row.prices[level.key] = {
    rate: level.factor.toFixed(2), source: 'auto',
    amount: guideAmount(row.cost, level.factor).toFixed(2),
  };
}

export function makeRows(): Spec[] {
  const costs = [1200, 1400, 1600, 1800, 1100, 1300, 1500, 1700, 1350, 1550, 1750, 1950];
  const stock = [12, 8, 6, 4, 10, 8, 6, 4, 8, 6, 4, 2];
  const missing: Record<number, Level['key'][]> = { 2: ['b'], 6: ['a'], 7: ['a', 'b'], 11: ['guide'] };
  return costs.map((cost, id) => {
    const row: Spec = {
      id, cost, size: sizes[id % 4], style: styles[Math.floor(id / 4)], quantity: stock[id],
      prices: {} as Spec['prices'], pending: !!missing[id],
    };
    for (const level of levels) {
      if (missing[id]?.includes(level.key)) row.prices[level.key] = { amount: '', rate: '', source: 'manual' };
      else automatic(row, level);
    }
    if (id === 1 || id === 9) updatePrice(row, levels[1], 'rate', '1.35');
    if (id === 5) updatePrice(row, levels[0], 'rate', '2.90');
    return row;
  });
}
