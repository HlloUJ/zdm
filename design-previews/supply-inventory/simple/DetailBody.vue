<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { HeadMenu as THeadMenu, Menu as TMenu } from 'tdesign-vue-next'
import { BuildingIcon, HistoryIcon, LockOnIcon, HousesIcon } from 'tdesign-icons-vue-next'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import DistributionTable from './DistributionTable.vue'
import HeldOrders from './HeldOrders.vue'
import MovementTable from './MovementTable.vue'
import GroupedHolds from './GroupedHolds.vue'
import LocationAddress from './LocationAddress.vue'
import { sections, useWorkspace, type Section } from './detailState'
import './detail.css'

const props=defineProps<{design:number;narrow?:boolean}>()
const {info,active,show,sharedSite,changeSite,panelWidth:width}=useWorkspace()
const p=computed(()=>info.value.product)
const icons={locations:BuildingIcon,orders:LockOnIcon,history:HistoryIcon}
const vertical=computed(()=>props.design===2 && !props.narrow)
const panel=ref<HTMLElement>()
const header=ref<HTMLElement>()
const headerHeight=ref(190)
const compact=computed(()=>width.value<1140 || props.design===5)
const narrowTable=computed(()=>width.value<980)
const sectionComponents={locations:DistributionTable,orders:HeldOrders,history:MovementTable}
const sites=computed(()=>[{
  name:'',label:'全部仓库',...info.value.balance,
},...p.value.warehouses.map(name=>{
  const site=info.value.sites.find(row=>row.name===name)
  return {name,label:name,total:site?.total??0,locked:site?.locked??0,available:site?.available??0}
})])
const site=computed(()=>sites.value.find(s=>s.name===sharedSite.value) || sites.value[0])
const observer=new ResizeObserver(entries=>{
  for (const entry of entries) {
    if (entry.target===panel.value) width.value=entry.contentRect.width
    if (entry.target===header.value) headerHeight.value=entry.target.getBoundingClientRect().height
  }
})
onMounted(()=>{
  observer.observe(panel.value!)
  observer.observe(header.value!)
})
onBeforeUnmount(()=>observer.disconnect())
watch(active,()=>{
  if (props.design===5) nextTick(()=>panel.value?.scrollIntoView({block:'start'}))
})
function switchArea(value:unknown) { show(value as Section) }
</script>

<template>
  <div class="detail-record" :class="{vertical}" :data-design="design" :data-spec="p.specId"
    :style="{'--stock-header':(vertical?0:headerHeight)+'px'}">
    <div ref="header" class="detail-head" data-overview>
      <div class="detail-identity">
        <div class="detail-product">
          <img :src="p.image" :alt="p.name" :width="vertical?96:design===5?56:68" :height="vertical?96:design===5?56:68" draggable="false"/>
          <div>
            <div class="detail-title"><strong>{{p.name}}</strong><span>{{p.spec}}</span></div>
            <div class="detail-ids">
              <span>商品ID：{{p.productId}}<ProductIdCopy v-if="p.productId" kind="商品" :value="p.productId"/></span>
              <span>规格ID：{{p.specId}}<ProductIdCopy v-if="p.specId" kind="规格" :value="p.specId"/></span>
            </div>
          </div>
        </div>
        <dl class="detail-balance">
          <div><dt>总库存</dt><dd data-balance="total">{{info.balance.total}}</dd></div>
          <div><dt>锁定库存</dt><dd data-balance="held">{{info.balance.locked}}</dd></div>
          <div><dt>可售库存</dt><dd data-balance="available" :class="{'detail-zero':!info.balance.available}">{{info.balance.available}}</dd></div>
        </dl>
      </div>
      <nav aria-label="库存详情导航" class="detail-nav">
        <t-radio-group v-if="design===5" variant="default-filled" :value="active" @change="switchArea">
          <t-radio-button v-for="item in sections" :key="item.key" :data-section="item.key" :value="item.key">{{item.label}}</t-radio-button>
        </t-radio-group>
        <component v-else :is="vertical ? TMenu : THeadMenu" :value="active" v-bind="vertical?{width:'100%'}:{}" @change="switchArea">
          <t-menu-item v-for="item in sections" :key="item.key" :data-section="item.key" :value="item.key"
            :aria-current="active===item.key?'page':undefined">
            <template #icon><component :is="icons[item.key]"/></template>
            {{item.label}}
          </t-menu-item>
        </component>
      </nav>
    </div>
    <div class="detail-workarea">
      <aside v-if="design===3" class="warehouse-panel">
        <div class="rail-title"><HousesIcon size="18px"/>存放仓库</div>
        <div class="site-selection">
          <t-menu width="100%" aria-label="选择仓库" :value="site.name || '*'" @change="changeSite($event==='*'?'':String($event))">
            <t-menu-item v-for="row in sites" :key="row.name" :value="row.name || '*'" :data-warehouse="row.label">
              <div class="rail-line"><span>{{row.label}}</span><span>{{row.total}}</span></div>
            </t-menu-item>
          </t-menu>
        </div>
        <div class="site-snapshot">
          <div class="rail-line">
            <strong>{{site.name || '全部仓库'}}</strong>
            <LocationAddress v-if="site.name" :position="{warehouse:site.name}"/>
          </div>
          <div class="rail-line"><span class="detail-muted">总库存</span>{{site.total}}</div>
          <div class="rail-line"><span class="detail-muted">锁定库存</span>{{site.locked}}</div>
          <div class="rail-line"><span class="detail-muted">可售库存</span><span :class="{'detail-zero':!site.available}">{{site.available}}</span></div>
        </div>
      </aside>
      <div ref="panel" class="detail-panel" :data-current="active" :aria-label="sections.find(s=>s.key===active)?.label">
        <component :is="sectionComponents[active]" :compact="compact" :narrow="narrowTable"/>
      </div>
      <GroupedHolds v-if="design===4"/>
    </div>
  </div>
</template>
