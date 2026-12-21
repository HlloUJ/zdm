<script setup lang="ts">
import { computed, ref } from 'vue'
import { Timeline as TTimeline, TimelineItem as TTimelineItem } from 'tdesign-vue-next'
import { Icon } from 'tdesign-icons-vue-next'
import type { RecordRow } from '../v2/sample'

type Shipment = Pick<RecordRow, 'id'|'time'|'state'|'info'> & { quantity: number; sentAt?: string }
const props = defineProps<{ shipments: Shipment[] }>()
const selected = ref(Math.max(0, props.shipments.findIndex(p => p.state !== '已签收')))
const parcel = computed(() => props.shipments[selected.value])
// Simulated carrier scans preceding the latest event in the order fixtures.
type Scan = { time: string; state: string; message: string }
const history: Record<string, Scan[]> = {
 SF1234567801: [
  { time:'12-15 14:06', state:'派送中', message:'快件正在派送，请保持电话畅通。' },
  { time:'12-15 09:24', state:'运输中', message:'快件已到达上海徐汇区漕溪北路营业点。' },
  { time:'12-15 06:45', state:'运输中', message:'快件已离开上海转运中心，发往徐汇区。' },
  { time:'12-14 18:30', state:'运输中', message:'快件已离开杭州转运中心，发往上海。' },
  { time:'12-14 12:18', state:'已揽收', message:'顺丰速运已在杭州揽收快件。' }
 ],
 SF1234567803: [
  { time:'12-18 12:05', state:'运输中', message:'快件已到达杭州转运中心。' },
  { time:'12-18 10:32', state:'运输中', message:'快件已离开杭州萧山营业点，发往杭州转运中心。' },
  { time:'12-18 09:15', state:'已揽收', message:'顺丰速运已在杭州萧山营业点揽收快件。' }
 ],
 JD1234567802: [
  { time:'12-17 10:20', state:'派送中', message:'上海徐汇站配送员正在派送，请保持电话畅通。' },
  { time:'12-17 08:36', state:'运输中', message:'包裹已到达上海徐汇站。' },
  { time:'12-16 18:50', state:'运输中', message:'包裹已离开杭州分拣中心，发往上海。' },
  { time:'12-16 11:08', state:'已揽收', message:'京东物流已揽收包裹。' }
 ],
 SF1234567811: [
  { time:'12-18 12:46', state:'运输中', message:'快件已离开宁波营业点，发往杭州转运中心。' },
  { time:'12-18 11:52', state:'已揽收', message:'顺丰速运已在宁波揽收快件。' }
 ]
}
const trace = computed(() => {
 const {id, info, time, state} = parcel.value
 const [carrier, ...message] = info.split(' · ')
 const latest = {time, state, message:message.join(' · ') || info}
 return {
  carrier:message.length ? carrier : '',
  scans:[latest, ...(history[id] ?? [])].sort((a,b) => b.time.localeCompare(a.time))
 }
})
function choose(index: number, event: MouseEvent) {
 selected.value = index
 const panel = (event.currentTarget as HTMLElement).closest('.t-tabs__content')
 if (panel) panel.scrollTop = 0
}
</script>

<template>
 <section class="parcel-trace" aria-label="物流轨迹">
  <div class="parcel-header">
   <div v-if="shipments.length > 1" class="parcel-picker" role="group" aria-label="选择包裹">
    <t-button v-for="(p,i) in shipments" :key="p.id" variant="outline" size="small"
      :theme="i === selected ? 'primary' : 'default'" :aria-pressed="i === selected" @click="choose(i,$event)">
     包裹 {{i + 1}}<span class="parcel-summary">{{p.quantity}} 件 · {{p.state}}</span>
    </t-button>
   </div>
   <div :key="parcel.id" class="parcel-info">
    <Icon name="vehicle" size="16"/><strong>{{trace.carrier}}</strong>
    <span>{{parcel.id}}</span>
    <span v-if="shipments.length === 1" class="parcel-quantity">发货 {{parcel.quantity}} 件</span>
    <span v-if="parcel.sentAt" class="sent-at">{{parcel.sentAt}} 发货</span>
   </div>
  </div>
  <t-timeline :key="parcel.id" aria-live="polite">
   <t-timeline-item v-for="(scan,i) in trace.scans" :key="i" :dot-color="i ? 'default' : 'primary'">
    <template #label><time :datetime="'2026-'+scan.time.replace(' ','T')">{{scan.time}}</time></template>
    <div class="trace-event">
     <span class="trace-state">{{scan.state}}</span><span>{{scan.message}}</span>
    </div>
   </t-timeline-item>
  </t-timeline>
 </section>
</template>

<style scoped>
.parcel-trace { font: var(--td-font-body-small); }
.parcel-header { position: sticky; top: 0; z-index: 2; background: var(--surface); padding-block: 4px 12px; }
.parcel-picker { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.parcel-picker .t-button { font-size: inherit; }
.parcel-picker [aria-pressed=true] { background: var(--soft); border-color: var(--td-brand-color-3); }
.parcel-summary { margin-left: 10px; }
.parcel-info { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.parcel-info .t-icon { color: var(--muted); }
.parcel-quantity { margin-left: 4px; padding-left: 12px; border-left: 1px solid var(--rule); color: var(--muted); }
.sent-at { margin-left: 4px; color: var(--muted); }
.parcel-trace :deep(.t-timeline) { padding-block: 4px; }
.parcel-trace :deep(.t-timeline-item) { min-height: 0; color: var(--muted); }
.parcel-trace :deep(.t-timeline-item__label),
.parcel-trace :deep(.t-timeline-item__content) { font: var(--td-font-body-small); line-height: 20px; color: inherit; }
.parcel-trace :deep(.t-timeline-item__content) { padding: 0 0 0 14px; min-width: 0; }
.parcel-trace :deep(.t-timeline-item:not(:last-child)) { padding-bottom: 12px; }
.parcel-trace :deep(.t-timeline-item__wrapper .t-timeline-item__tail) {
 top: 10px; height: calc(100% + 12px); padding: 0; border-left-width: 1px;
}
.parcel-trace :deep(.t-timeline-item__wrapper .t-timeline-item__dot) {
 top: 6px; background: var(--td-component-border); z-index: 1;
}
.parcel-trace :deep(.t-timeline-item:first-child) { color: var(--blue); }
.parcel-trace :deep(.t-timeline-item:first-child .t-timeline-item__dot) {
 background: var(--blue); box-shadow: 0 0 0 4px var(--soft);
}
.trace-event { display: flex; align-items: baseline; gap: 12px; overflow-wrap: anywhere; }
.trace-state { flex: 0 0 3em; font-weight: 500; }
@container workspace (height < 320px) {
 .parcel-header { position: static; }
}
</style>
