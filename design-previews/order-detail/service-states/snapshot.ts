// This module is only resolved by the standalone preview build.
export async function getStoreSalesOrderDetail(id: string) {
  return {
    id, recipientName: '林女士', recipientPhone: '138****5526',
    deliveryRegion: '杭州市西湖区', deliveryDetail: '文三路 68 号 2 栋 501 室', note: '上门前请先电话联系。',
  };
}
