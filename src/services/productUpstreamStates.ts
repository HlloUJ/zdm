export interface ProductUpstreamState {
  source: 'supply-chain' | 'admin';
  state: 'warehouse' | 'selling' | 'recycle' | 'purged';
}

export function upstreamStateText({ source, state }: ProductUpstreamState): string {
  const name = source === 'supply-chain' ? '供应链' : '运营';
  switch (state) {
    case 'selling': return name + '已上架该商品';
    case 'warehouse': return '该商品已被' + name + '放入仓库';
    case 'recycle': return '该商品已被' + name + '放入回收站';
    case 'purged': return '该商品已被' + name + '彻底删除';
  }
}

export function labeledProductIds(rows: { id: number; upstreamStates?: ProductUpstreamState[] }[]) {
  return rows.filter(row => row.upstreamStates?.length).map(row => row.id);
}
