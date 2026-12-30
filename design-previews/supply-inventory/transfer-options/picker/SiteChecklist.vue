<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Tabs as TTabs, TabPanel as TTabPanel } from 'tdesign-vue-next'
import { CloseIcon } from 'tdesign-icons-vue-next'
import { matches, type Choice } from './directory'
import LocationOption from './LocationOption.vue'

const props=defineProps<{locations:Choice[]; picked:Choice[]; selected:Set<string>; query:string}>()
const emit=defineEmits<{toggle:[item:Choice];clear:[];clearQuery:[]}>()
const types=['仓库','门店','租户','供应商'] as const
const tabs=['全部',...types] as const
const active=ref<typeof tabs[number]>('全部')
const groups=computed(()=>types.map(category=>{
  const sites=props.locations.filter(item=>item.category===category)
  return {category,sites,items:sites.filter(item=>matches(item,props.query))}
}))
const shown=computed(()=>groups.value.filter(group=>active.value==='全部'||group.category===active.value))
const count=(tab:string)=>groups.value.reduce((n,g)=>n+(tab==='全部'||g.category===tab?g.items.length:0),0)
const size=computed(()=>shown.value.reduce((n,g)=>n+g.sites.length,0))
const work=ref<HTMLElement>()
const list=ref<HTMLElement>()
const results=ref<HTMLElement>()
const searchHeight=ref<string>()
// Keep the search field still during typing. A new tab sizes itself to its content.
watch(()=>!!props.query,searching=>{
  searchHeight.value=searching && work.value ? work.value.clientHeight+'px' : undefined
})
watch(active,()=>{searchHeight.value=undefined})
watch([active,()=>props.query],()=>{
  if(results.value) results.value.scrollTop=0
})
watch(()=>props.picked.length,async(n,previous)=>{
  if(n<=previous) return
  await nextTick()
  if(list.value) list.value.scrollTop=list.value.scrollHeight
})
async function moveTab(event:KeyboardEvent) {
  const index=tabs.indexOf(active.value)
  const delta=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0
  if(!delta && !['Home','End'].includes(event.key)) return
  event.preventDefault()
  active.value=event.key==='Home' ? tabs[0] : event.key==='End' ? tabs[tabs.length-1] : tabs[(index+delta+tabs.length)%tabs.length]
  await nextTick()
  work.value?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus()
}
</script>

<template>
  <div ref="work" class="target-work site-checklist" :data-compact="size<=2 || undefined" :style="{height:searchHeight}">
    <div class="site-catalog">
      <div class="site-tabs" role="tablist" aria-label="调入地点分类" @keydown="moveTab">
        <TTabs v-model="active">
          <TTabPanel v-for="tab in tabs" :key="tab" :value="tab">
            <template #label>
              <span role="tab" :aria-selected="active===tab" :tabindex="active===tab?0:-1" aria-controls="site-results">
                {{tab}}<span aria-hidden="true">{{count(tab)}}</span>
              </span>
            </template>
          </TTabPanel>
        </TTabs>
      </div>
      <div id="site-results" class="target-scroll" role="tabpanel" ref="results" :aria-label="active">
        <div v-if="count(active)" class="catalog-items">
          <div v-for="group in shown" :key="group.category" :data-section="group.category">
            <LocationOption v-for="item in group.items" :key="item.id" :item="item" :checked="selected.has(item.id)"
              address :show-category="active==='全部'" @toggle="emit('toggle',item)"/>
          </div>
        </div>
        <div v-else class="target-empty">
          <span>{{query?'未找到匹配的调入地点':'暂无可选的调入地点'}}</span>
          <t-link v-if="query || active!=='全部'" theme="primary" href="#" @click.prevent="active='全部';emit('clearQuery')">显示全部</t-link>
        </div>
      </div>
    </div>
    <aside class="target-picked" aria-label="已选调入地点">
      <div class="picked-head">
        <strong aria-live="polite">已选 <b>{{picked.length}}</b> 处</strong>
        <t-link v-if="picked.length" theme="primary" href="#" @click.prevent="emit('clear')">清空</t-link>
      </div>
      <div v-if="!picked.length" class="target-empty">暂未选择调入地点</div>
      <div v-else ref="list" class="picked-list">
        <div v-for="item in picked" :key="item.id" :data-picked="item.target.site">
          <div>
            <strong>{{item.target.site}}</strong>
            <small v-if="item.owner">{{item.owner}}</small>
          </div>
          <t-button shape="square" variant="text" theme="default" size="small" :aria-label="'移除'+item.target.site" @click="emit('toggle',item)">
            <template #icon><CloseIcon/></template>
          </t-button>
          <small class="picked-address">{{item.target.address}}</small>
        </div>
      </div>
    </aside>
  </div>
</template>
