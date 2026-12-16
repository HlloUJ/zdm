import cabinet from '../selection-grid/assets/18.jpg';
import { catalogOrderLine, type Product } from '@/pages/order/sales/cashier/model';

export const staff = ['林晓雨', '周明', '陈佳宁', '王思远', '刘洋', '赵欣'].map((label, i) => ({ value: String(i), label }));
export const loginId = staff[0].value;
export const product: Product = {
  id: '298868041720', displayId: '298868041720', name: '白灰纹大理石双盆浴室柜',
  kind: '成品现货', category: '浴室柜 / 壁挂式浴室柜 / 双盆壁挂式浴室柜', picture: { url: cabinet },
  specs: [14000, 16800, 19600].map((price, i) => ({
    id: 'cabinet-' + i, values: ['【进口芬迪白】纯天然高端奢石餐桌+' + (i + 4) + '椅-全新升级双重承托'],
    cents: price * 100, stock: null,
  })),
};
export const pairings: Product[] = ['餐桌安装', '台面安装', '上门量尺', '送货入户'].map((name, i) => ({
  name, id: String(i), displayId: ['299264433981', '299264413797', '299264413531', '299264403437'][i],
  kind: '服务', category: null, picture: { icon: 'install' },
  specs: [{ id: 'service-' + i, values: ['单次服务'], cents: [100, 200, 100, 400][i] * 100, stock: null }],
}));
export const lines = [catalogOrderLine(product, product.specs[2]), ...pairings.map(p => catalogOrderLine(p, p.specs[0]))];
export const total = lines.reduce((sum, line) => sum + line.cents * line.quantity, 0);
export const selectedIds = new Set(lines.map(line => line.id));
