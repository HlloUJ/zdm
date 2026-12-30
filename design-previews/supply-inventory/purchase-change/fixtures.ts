import image from '../../selection-grid/assets/04.jpg'
import { addresses, type Position } from '../simple/detail'
import { own, external, unheld } from '../simple/stock'

export const product = {
  id: 'C100826', name: '岩板圆餐桌', kind: '成品现货', spec: '奶油白 / 直径 1.5 米',
  productId: '299661241826', specId: '299661244026', image,
}

// Two independent sample lines. Only the selected location and status are transferable.
export function line(toUnpaid: boolean): Position {
  const source = toUnpaid
    ? { warehouse: '装点猫中心仓', stockType: own, quantity: 22, locked: 2, provider: '' }
    : { warehouse: '福建石材厂仓库', stockType: external, quantity: 20, locked: 2, provider: '福建石材厂' }
  return {
    ...source, key: toUnpaid ? '0' : '3', total: source.quantity, available: unheld(source),
    address: addresses[source.warehouse], place: toUnpaid ? '装点猫仓库' : '供应商',
  }
}
