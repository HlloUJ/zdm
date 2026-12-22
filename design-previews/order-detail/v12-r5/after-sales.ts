import type { RecordRow } from '../v2/sample'

type Kind = '退货' | '换货' | '维修'
type Case = RecordRow & { kind: Kind }

function ticket(id: string, time: string, item: number, kind: Kind, state: '处理中' | '已完成', note: string): Case {
  return {
    tab: '售后记录', id, time, kind, state, items: { [item]: 1 },
    tone: state === '处理中' ? 'active' : 'done', info: kind + ' · ' + note
  }
}

// Each ticket counts once. Only a completed return contributes to the returned quantity.
export const tickets = [
  ticket('SH26121804', '12-18 16:10', 8, '退货', '已完成', '两次换货后仍不满意，门店已收回浴室柜 1 件。'),
  ticket('SH26121803', '12-18 15:40', 2, '退货', '处理中', '客户申请退回餐椅 1 件，等待上门取件。'),
  ticket('SH26121802', '12-18 15:05', 2, '换货', '处理中', '另有 1 把餐椅椅背磨损，正在安排换货。'),
  ticket('SH26121801', '12-18 14:20', 3, '维修', '处理中', '客户反馈台面有划痕，已收到照片，等待核实。'),
  ticket('SH26121702', '12-17 17:20', 2, '维修', '已完成', '已上门调平椅脚，客户确认修复。'),
  ticket('SH26121701', '12-17 10:15', 8, '换货', '已完成', '换入的柜门有色差，已完成第二次换货。'),
  ticket('SH26121501', '12-15 18:30', 8, '换货', '已完成', '柜体边角磕碰，已完成第一次换货。')
]

export function summarize(rows: RecordRow[], id: number) {
  const cases = rows.filter((r): r is Case => r.tab === '售后记录' && !!r.items[id] && 'kind' in r)
    .sort((a, b) => Number(b.tone === 'active') - Number(a.tone === 'active') || b.time.localeCompare(a.time))
  const active = cases.filter(r => r.tone === 'active').length
  const returned = cases.reduce((n, r) => n + (r.kind === '退货' && r.tone === 'done' ? r.items[id] : 0), 0)
  const groups = Array.from(new Set(cases.map(r => r.kind)), kind => {
    const matches = cases.filter(r => r.kind === kind)
    return { kind, total: matches.length, pending: matches.filter(r => r.tone === 'active').length }
  })
  return { cases, active, returned, groups }
}
