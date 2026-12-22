import type { ConfirmationIssue } from '@/services/storeSalesOrders';
import type { OrderLine } from './cashier/model';

const sections = { owner: '订单负责人', buyer: '下单人信息', shipping: '收货信息', goods: '商品信息', total: '订单金额' };
const fields: Record<string, string> = {
  missing: '选择订单负责人', buyerName: '填写下单人姓名', phone: '填写下单人联系电话',
  recipientName: '填写收货人姓名', recipientPhone: '填写收货人联系电话', region: '完善收货地址',
  detail: '填写详细地址', empty: '添加商品', name: '完善商品名称', specification: '完善商品规格',
  duplicate: '移除重复规格', quantity: '修改商品数量', price: '核对商品单价', amount: '核对商品金额',
};

export function confirmationWarning(issues: ConfirmationIssue[]) {
  const groups = [...new Set(issues.map(issue => issue.section))];
  if (groups.length >= 3) return '订单信息不完整，请先编辑订单并完善相关信息';
  if (groups.length === 2) {
    if (groups.includes('owner')) return '请先选择订单负责人并完善' + sections[groups.find(key => key !== 'owner')!] + '后再确认订单';
    return '请先完善' + groups.map(key => sections[key]).join('和') + '后再确认订单';
  }
  const issue = issues[0];
  if (issue.field === 'inactive') return '订单负责人已不可用，请重新选择后再确认订单';
  if (issue.field === 'total') return '订单金额计算异常，请核对订单金额后再确认订单';
  const action = issues.length === 1 && fields[issue.field] || '完善' + sections[issue.section];
  const name = issue.name && issues.length === 1 && issue.name.length <= 12 ? '「' + issue.name + '」的' : '';
  return '请先' + action.slice(0, 2) + name + action.slice(2) + '后再确认订单';
}

export function lineProblems(issues: ConfirmationIssue[] | undefined, lines: OrderLine[], line: OrderLine) {
  if (!line.lineId) return '';
  return issues?.filter(issue => issue.lineId === line.lineId).map(({ field }) => {
    if (field === 'duplicate' && lines.filter(item => item.specId === line.specId).length < 2) return '';
    if (field === 'quantity' && line.quantity > 0) return '';
    if (field === 'amount') return '商品金额异常，请核对后保存修改';
    return fields[field] + '，请返回选品页移除或更换';
  }).filter(Boolean).join('，') ?? '';
}
