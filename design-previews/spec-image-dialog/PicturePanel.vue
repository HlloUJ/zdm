<script setup lang="ts">
import { computed } from 'vue';
import type { BaseTableCol } from 'tdesign-vue-next';
import PhotoSlot from './PhotoSlot.vue';
import { combinations, type Combination, type Group } from './samples';
const props = defineProps<{
  groups: Group[]; level: number; plan: number; images: Record<string,string>;
}>();
const emit = defineEmits<{ change:[key:string,src:string]; preview:[item:Combination] }>();
const current = computed(()=>props.groups[props.level-1]);
const slots = computed(()=>combinations(props.groups.slice(0,props.level)));
const count = computed(()=>slots.value.filter(s=>props.images[s.key]).length);
const instructions = computed(()=>props.level===2
  ? '同一颜色、尺寸下，所有款式共用一张图'
  : props.level===3 ? '每个颜色、尺寸和款式组合单独上传' : '同一颜色下，所有尺寸和款式共用一张图');

const columns = computed<BaseTableCol[]>(() => {
  const prior = props.groups.slice(0,props.level-1).map((g,i)=>({
    colKey:'parent'+i,title:g.name,align:'center' as const,
    width: props.plan===2 ? 96 : 148,
  }));
  return [...prior,...current.value.values.filter(v=>v.text.trim()).map(v=>({
    colKey:v.id,title:v.text,align:'center' as const,
  }))];
});
const data = computed(() => combinations(props.groups.slice(0,props.level-1)).map(pre=>{
  const row:Record<string,any> = { key:pre.key };
  pre.values.forEach((v,i)=>row['parent'+i]=v.text);
  for (const slot of slots.value) {
    if (slot.key.startsWith(pre.key+'/')) row[slot.values.at(-1)!.id]=slot;
  }
  return row;
}));
function merged(rows: Record<string,any>[], index:number, fields:string[]) {
  const matches=(i:number)=>fields.every(key=>rows[i]?.[key]===rows[index][key]);
  if(index>0 && matches(index-1)) return {rowspan:0,colspan:0};
  let span=1;
  while(index+span<rows.length && matches(index+span)) span++;
  return {rowspan:span,colspan:1};
}
const span = computed(()=>({rowIndex,col}:{rowIndex:number;col:BaseTableCol}) => {
  if(props.level===3 && col.colKey==='parent0') return merged(data.value,rowIndex,['parent0']);
});
const listColumns = computed<BaseTableCol[]>(()=>[
  ...props.groups.slice(0,props.level).map((g,i)=>({title:g.name, colKey:'value'+i, align:'center' as const})),
  {title:'规格图片',colKey:'upload',width:220},
]);
const list = computed(()=>slots.value.map(slot=>({
  key:slot.key, slot, ...Object.fromEntries(slot.values.map((v,i)=>['value'+i,v.text])),
})));
const listSpan = computed(()=>({rowIndex,colIndex}:{rowIndex:number;colIndex:number}) => {
  if(colIndex<props.level-1) return merged(list.value,rowIndex,Array.from({length:colIndex+1},(_,i)=>'value'+i));
});
const byColour = computed(()=>props.groups[0].values.filter(c=>c.text.trim()).map(colour=>({
  colour, slots:slots.value.filter(s=>s.values[0].id===colour.id),
  rows:data.value.filter(row=>row.key.split('/')[0]===colour.id),
})));
</script>

<template>
  <section class="panel" :class="'panel-'+plan" :data-level="level">
    <div class="picture-head">
      <strong>{{current.name}}图片</strong><span>{{instructions}}</span>
      <span class="count">已上传 <b>{{count}}</b> / {{slots.length}}</span>
    </div>
    <div v-if="!slots.length" class="prompt">请先填写属性值</div>
    <div v-else-if="level===1" class="first-level">
      <div v-for="item in slots" :key="item.key" class="tile">
        <PhotoSlot :item="item" :src="images[item.key]" @change="emit('change', item.key, $event)" @preview="emit('preview',item)" />
        <span>{{item.label}}</span>
      </div>
    </div>
    <t-base-table v-else-if="plan<=2" row-key="key" bordered size="small" :data="data" :columns="columns"
      :rowspan-and-colspan="span" :max-height="plan===2?470:390" table-layout="fixed">
      <template v-for="v in current.values" :key="v.id" #[v.id]="{row}">
        <PhotoSlot v-if="row[v.id]" :item="row[v.id]" :src="images[row[v.id].key]"
          @change="emit('change',row[v.id].key,$event)" @preview="emit('preview',row[v.id])" />
      </template>
    </t-base-table>
    <div v-else-if="plan===3" class="by-color">
      <section v-for="part in byColour" :key="part.colour.id" class="part">
        <strong>{{part.colour.text}}</strong>
        <t-base-table row-key="key" size="small" bordered :data="part.rows" :columns="columns.slice(1)" :max-height="350">
          <template v-for="v in current.values" :key="v.id" #[v.id]="{row}">
            <PhotoSlot v-if="row[v.id]" :item="row[v.id]" :src="images[row[v.id].key]"
              @change="emit('change',row[v.id].key,$event)" @preview="emit('preview',row[v.id])" />
          </template>
        </t-base-table>
      </section>
    </div>
    <t-base-table v-else-if="plan===4" row-key="key" bordered size="small" :columns="listColumns" :data="list"
      :rowspan-and-colspan="listSpan" :max-height="470">
      <template #upload="{row}">
        <PhotoSlot inline :item="row.slot" :src="images[row.key]" @change="emit('change',row.key,$event)" @preview="emit('preview',row.slot)" />
      </template>
    </t-base-table>
    <div v-else class="gallery">
      <section v-for="part in byColour" :key="part.colour.id">
        <strong>{{part.colour.text}}</strong>
        <div class="tiles">
          <div v-for="item in part.slots" :key="item.key" class="tile">
            <PhotoSlot :item="item" :src="images[item.key]" @change="emit('change',item.key,$event)" @preview="emit('preview',item)"/>
            <span>{{item.values.slice(1).map(v=>v.text).join(' / ')}}</span>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.panel {min-width:0;--photo:68px;display:grid;grid-template-columns:minmax(0,1fr);gap:var(--td-comp-margin-m);align-content:start}
.panel-1[data-level="2"]{--photo:88px}
.panel-2 {--photo:80px}
.panel-2[data-level="2"] {--photo:116px}
.panel-3 {--photo:84px}
.panel-3[data-level="2"] {--photo:108px}
.panel-4 {--photo:36px}
.panel-5 {--photo:104px}
.panel-5[data-level="2"]{--photo:120px}
.picture-head {display:flex;align-items:center;gap:var(--td-comp-margin-m);flex-wrap:wrap;font:var(--td-font-body-small)}
strong {font:var(--td-font-mark-medium);color:var(--td-text-color-primary)}
.count {margin-left:auto;font-variant-numeric: tabular-nums}
.count b {font:var(--td-font-mark-medium);color:var(--td-brand-color)}
.prompt {padding:var(--td-comp-paddingTB-xl);text-align:center}
.by-color {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--td-comp-margin-xl)}
.part {min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:var(--td-comp-margin-s)}
.gallery {display:grid;gap:var(--td-comp-margin-l)}
.gallery section {display:grid;align-items:center;grid-template-columns:100px 1fr;gap:var(--td-comp-margin-m);padding-block:var(--td-comp-paddingTB-m);border-top:1px solid var(--td-component-stroke)}
.tiles,.first-level{display:grid;grid-template-columns:repeat(auto-fit,minmax(136px,1fr));gap:var(--td-comp-margin-m)}
.tile {display:grid;gap:var(--td-comp-margin-s);justify-items:center;color:var(--td-text-color-primary);text-align:center;overflow-wrap:anywhere}
@media(max-height:860px){
  .panel[data-level="3"]:is(.panel-1,.panel-2){--photo:52px}
  .panel-4{--photo:32px}
  .panel-5{--photo:84px}
}
@media(min-width:781px) and (max-height:800px) {
  .panel-1 {gap:var(--td-comp-margin-xs)}
  .panel-1[data-level="2"]{--photo:66px}
  .panel-1[data-level="3"]{--photo:40px}
  .panel-3[data-level="3"]{--photo:54px}
  .panel-5[data-level]{--photo:80px}
  .gallery section{padding-block:var(--td-comp-paddingTB-xs)}
}
@media(max-width:780px){.by-color{grid-template-columns:minmax(0,1fr)}.gallery section{grid-template-columns:minmax(0,1fr)}}
</style>
