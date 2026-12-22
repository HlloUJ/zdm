import type { Page } from '@playwright/test';
import type { SalesOrder, SalesOrderPage } from '../../src/services/storeSalesOrders';
import { statuses } from '../../src/pages/order/status';

export const salesOrdersApi = /\/api\/store\/sales-orders(?:\?|$)/;
export const salesOrderStatuses = statuses.map(({ value }) => value);

export function salesOrderFixture(index: number, values: Partial<SalesOrder> = {}): SalesOrder {
  return {
    id: String(index),
    version: 'v1',
    number: `XS${String(index).padStart(13, '0')}`,
    status: 'pending',
    customerName: `接口客户 ${index}`,
    phone: '138****0001',
    ownerName: '接口负责人',
    creator: '接口创建人',
    createdAt: '2026-10-10T10:00:00',
    total: 9800,
    received: 0,
    outstanding: 9800,
    refund: 0,
    quantity: 1,
    shipped: 0,
    pending: 1,
    warnings: [],
    lines: [{
      id: `${index}-1`,
      sku: 'SKU-ORDER',
      sourceType: 'finished',
      serviceStatus: null,
      manualEntry: false,
      customized: false,
      name: '订单商品快照',
      specification: '1200 × 800 mm',
      unit: '件',
      imageUrl: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      price: 9800,
      amount: 9800,
      quantity: 1,
      cancelled: 0,
      shipped: 0,
      pending: 1,
    }],
    ...values,
  };
}

export function salesOrdersPage(
  orders: SalesOrder[],
  query: URLSearchParams,
  allowed = salesOrderStatuses,
): SalesOrderPage {
  const scoped = orders.filter((order) => allowed.includes(order.status));
  const requested = query.get('status');
  const status = requested === 'all' ? 'all' : allowed.find(value => value === requested) ?? allowed[0]!;
  const keyword = query.get('keyword') ?? '';
  const start = query.get('start');
  const end = query.get('end');
  const filtered = scoped.filter((order) =>
    (status === 'all' || order.status === status)
    && `${order.number} ${order.customerName} ${order.phone}`.includes(keyword)
    && (!start || order.createdAt.slice(0, 10) >= start)
    && (!end || order.createdAt.slice(0, 10) <= end),
  );
  const page = Number(query.get('page') ?? '1');
  const size = Number(query.get('pageSize') ?? '10');
  return {
    status,
    statuses: allowed.map((value) => ({ status: value, count: scoped.filter((order) => order.status === value).length })),
    owners: scoped.length ? [{ id: '7', name: '接口负责人' }] : [],
    items: filtered.slice((page - 1) * size, page * size),
    total: filtered.length,
  };
}

export async function installSalesOrdersMock(page: Page, orders: SalesOrder[], allowed = salesOrderStatuses) {
  await page.route('**/api/store/sales-orders/*/detail?**', (route) => {
    const url = new URL(route.request().url());
    const order = orders.find(row => row.id === url.pathname.split('/').at(-2)
      && row.status === url.searchParams.get('status') && allowed.includes(row.status));
    if (!order) return route.fulfill({ status: 403, json: { code: 403 } });
    return route.fulfill({ json: { code: 0, data: {
      id: order.id, recipientName: '收货人甲', recipientPhone: '137****0001',
      deliveryRegion: '上海市徐汇区', deliveryDetail: '测试路 1 号', note: '送货前联系',
    } } });
  });
  await page.route(salesOrdersApi, (route) => {
    const query = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: { code: 0, data: salesOrdersPage(orders, query, allowed) } });
  });
}
