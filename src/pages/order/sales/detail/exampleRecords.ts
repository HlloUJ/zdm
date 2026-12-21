import type { SalesOrderLine } from '@/services/storeSalesOrders';

// Temporary, read-only examples from order-detail/v12-r7. Never merge these into the order or action payload.
type Scan = { time: string; state: string; message: string };
const history: Record<string, Scan[]> = {
  SF1234567801: [
    { time: '12-15 14:06', state: '派送中', message: '快件正在派送，请保持电话畅通。' },
    { time: '12-15 09:24', state: '运输中', message: '快件已到达上海徐汇区漕溪北路营业点。' },
    { time: '12-15 06:45', state: '运输中', message: '快件已离开上海转运中心，发往徐汇区。' },
    { time: '12-14 18:30', state: '运输中', message: '快件已离开杭州转运中心，发往上海。' },
    { time: '12-14 12:18', state: '已揽收', message: '顺丰速运已在杭州揽收快件。' },
  ],
  SF1234567803: [
    { time: '12-18 12:05', state: '运输中', message: '快件已到达杭州转运中心。' },
    { time: '12-18 10:32', state: '运输中', message: '快件已离开杭州萧山营业点，发往杭州转运中心。' },
    { time: '12-18 09:15', state: '已揽收', message: '顺丰速运已在杭州萧山营业点揽收快件。' },
  ],
  JD1234567802: [
    { time: '12-17 10:20', state: '派送中', message: '上海徐汇站配送员正在派送，请保持电话畅通。' },
    { time: '12-17 08:36', state: '运输中', message: '包裹已到达上海徐汇站。' },
    { time: '12-16 18:50', state: '运输中', message: '包裹已离开杭州分拣中心，发往上海。' },
    { time: '12-16 11:08', state: '已揽收', message: '京东物流已揽收包裹。' },
  ],
  SF1234567811: [
    { time: '12-18 12:46', state: '运输中', message: '快件已离开宁波营业点，发往杭州转运中心。' },
    { time: '12-18 11:52', state: '已揽收', message: '顺丰速运已在宁波揽收快件。' },
  ],
};

function parcel(
  id: string,
  carrier: string,
  quantity: number,
  sentAt: string,
  time: string,
  state: string,
  message: string,
) {
  return { id, carrier, quantity, sentAt, state, scans: [{ time, state, message }, ...history[id]] };
}
export type Shipment = ReturnType<typeof parcel>;
export function exampleShipments(shipped: number): Shipment[] {
  if (shipped <= 0) return [];
  if (shipped === 1)
    return [parcel('SF1234567801', '顺丰速运', 1, '12-14 11:40', '12-15 17:52', '已签收', '收件人已签收。')];
  const last = Math.min(2, shipped - 1);
  return [
    parcel('JD1234567802', '京东物流', shipped - last, '12-16 10:20', '12-17 14:03', '已签收', '收件人已签收。'),
    parcel(
      'SF1234567803',
      '顺丰速运',
      last,
      '12-18 08:30',
      '12-18 13:25',
      '运输中',
      '已离开杭州转运中心，发往上海。',
    ),
  ];
}

type Kind = '退货' | '换货' | '维修';
function ticket(id: string, time: string, scenario: number, kind: Kind, state: '处理中' | '已完成', note: string) {
  return {
    id,
    time,
    scenario,
    kind,
    state,
    quantity: 1,
    tone: state === '处理中' ? 'active' : 'done',
    info: kind + ' · ' + note,
  };
}
const tickets = [
  ticket('SH26121804', '12-18 16:10', 1, '退货', '已完成', '两次换货后仍不满意，门店已收回商品 1 件。'),
  ticket('SH26121803', '12-18 15:40', 2, '退货', '处理中', '客户申请退回商品 1 件，等待上门取件。'),
  ticket('SH26121802', '12-18 15:05', 2, '换货', '处理中', '另有 1 件商品磨损，正在安排换货。'),
  ticket('SH26121801', '12-18 14:20', 3, '维修', '处理中', '客户反馈商品有划痕，已收到照片，等待核实。'),
  ticket('SH26121702', '12-17 17:20', 2, '维修', '已完成', '已上门维修，客户确认修复。'),
  ticket('SH26121701', '12-17 10:15', 1, '换货', '已完成', '换入的商品有色差，已完成第二次换货。'),
  ticket('SH26121501', '12-15 18:30', 1, '换货', '已完成', '商品边角磕碰，已完成第一次换货。'),
];

export function exampleCases(line: SalesOrderLine) {
  const scenario =
    line.sourceType === 'service' || !line.shipped ? 0 : line.customized ? 3 : line.shipped > 1 ? 2 : 1;
  const cases = tickets.filter((r) => r.scenario === scenario);
  const active = cases.filter((r) => r.tone === 'active').length;
  const returned = cases.reduce((n, r) => n + (r.kind === '退货' && r.tone === 'done' ? r.quantity : 0), 0);
  const groups = Array.from(new Set(cases.map((r) => r.kind)), (kind) => {
    const matches = cases.filter((r) => r.kind === kind);
    return { kind, total: matches.length, pending: matches.filter((r) => r.tone === 'active').length };
  });
  return { cases, active, returned, groups };
}

export function exampleCustomRecords(line: SalesOrderLine) {
  if (!line.customized || line.quantity === line.cancelled) return [];
  return line.shipped
    ? [{ id: 'DZ26120102', time: '12-13 11:45', state: '定制完成', tone: 'done', info: '已按确认尺寸完成生产。' }]
    : [
        {
          id: 'DZ26120101',
          time: '12-18 15:40',
          state: '定制延期 2 天',
          tone: 'error',
          info: '原定 12 月 16 日完工，正在核对尺寸。',
        },
      ];
}
