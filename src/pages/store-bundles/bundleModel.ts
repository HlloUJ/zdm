export const kinds = ['成品现货', '配件', '服务'] as const;
export type Kind = (typeof kinds)[number];
export type Price = [string, string];
export interface Product {
  /** Product type and unified catalog ID, or service type and service ID. */
  id: string;
  displayId: string;
  kind: Kind;
  name: string;
  sourceStatus: string;
  image?: string;
  icon?: string;
  storeCategoryId?: number;
  categoryName?: string | null;
  price: Price | null;
}
export type Shelf = 'warehouse' | 'selling' | 'recycle';
export type Member = { product: Product; quantity: number };
export type Bundle = { id: number; shelf: Shelf; createdAt: string; members: Member[] };
export type BundleAction = 'edit' | 'shelf' | 'off-shelf' | 'delete' | 'purge' | 'restore-stock';
export type BundleBatchAction = Exclude<BundleAction, 'edit'> | 'clear-recycle';
export const isStockProduct = (p: Product) => p.kind !== '服务';
export const missingPriceText = '缺价';
type ProductUsage = 'catalog' | 'member';
export function unavailableState(p: Product, usage: ProductUsage = 'catalog') {
  if (usage === 'member' && isStockProduct(p) && p.sourceStatus === '仓库中') return '已放入仓库';
  if (p.sourceStatus === '已放入仓库') return p.sourceStatus;
  if (['停用', '已停用'].includes(p.sourceStatus)) return '已停用';
  if (['回收站', '彻底删除', '删除'].includes(p.sourceStatus)) return '已删除';
}
export function unavailableHint(p: Product, usage: ProductUsage = 'catalog') {
  if (p.sourceStatus === '回收站') return '该商品已放入回收站';
  const state = unavailableState(p, usage);
  return state && '该商品' + state;
}
function cents(amount: string) {
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
function decimal(value: bigint) {
  return value / 100n + '.' + (value % 100n).toString().padStart(2, '0');
}
export function total(members: Member[]): Price | null {
  if (!members.length) return null;
  let min = 0n,
    max = 0n;
  for (const { product, quantity } of members) {
    if (!product.price || !Number.isSafeInteger(quantity) || quantity < 1) return null;
    min += cents(product.price[0]) * BigInt(quantity);
    max += cents(product.price[1]) * BigInt(quantity);
  }
  return [decimal(min), decimal(max)];
}
function amount(value: string) {
  const [whole, fraction] = decimal(cents(value)).split('.');
  return BigInt(whole).toLocaleString('zh-CN') + '.' + fraction;
}
export function money(price: Price | null) {
  if (!price) return '¥缺价';
  const low = amount(price[0]),
    high = amount(price[1]);
  return '¥' + (low === high ? low : low + '～' + high);
}
export const summary = (members: Member[]) => members.map((m) => m.product.name + ' ×' + m.quantity).join('、');
