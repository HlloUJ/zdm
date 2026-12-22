import { describe, expect, it } from 'vitest';
import { confirmationWarning } from './confirmation';
import type { ConfirmationIssue } from '@/services/storeSalesOrders';

describe('确认订单完整性提示', () => {
  const name: ConfirmationIssue = { section: 'buyer', field: 'buyerName' };
  const phone: ConfirmationIssue = { section: 'buyer', field: 'phone' };
  const address: ConfirmationIssue = { section: 'shipping', field: 'region' };
  const product: ConfirmationIssue = { section: 'goods', field: 'specification', name: '芬迪白' };
  it('按分区数合并，三处及以上只提示编辑订单', () => {
    expect(confirmationWarning([name])).toBe('请先填写下单人姓名后再确认订单');
    expect(confirmationWarning([name, phone])).toBe('请先完善下单人信息后再确认订单');
    expect(confirmationWarning([name, phone, address])).toBe('请先完善下单人信息和收货信息后再确认订单');
    expect(confirmationWarning([name, phone, address, product])).toBe('订单信息不完整，请先编辑订单并完善相关信息');
  });
  it('商品名称过长时不在短提示中展开', () => {
    expect(confirmationWarning([product])).toBe('请先完善「芬迪白」的商品规格后再确认订单');
    expect(confirmationWarning([{ ...product, name: '长'.repeat(100) }])).toBe('请先完善商品规格后再确认订单');
  });
});
