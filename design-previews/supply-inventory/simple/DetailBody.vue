<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { HeadMenu as THeadMenu } from 'tdesign-vue-next'
import { BuildingIcon, HistoryIcon, LockOnIcon } from 'tdesign-icons-vue-next'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import DistributionTable from './DistributionTable.vue'
import HeldOrders from './HeldOrders.vue'
import MovementTable from './MovementTable.vue'
import { sections, useWorkspace, type Section } from './detailState'
import { stockTypes, count } from './stock'
import PurchaseStatus from './PurchaseStatus.vue'
import './detail.css'

const {info,active,show,stacked,panelWidth:width}=useWorkspace()
const p=computed(()=>info.value.product)
const icons={locations:BuildingIcon,orders:LockOnIcon,history:HistoryIcon}
const panel=ref<HTMLElement>()
const header=ref<HTMLElement>()
const headerHeight=ref(190)
const compact=computed(()=>width.value<1140)
const narrowTable=computed(()=>width.value<980)
const sectionComponents={locations:DistributionTable,orders:HeldOrders,history:MovementTable}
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
function switchArea(value:unknown) { show(value as Section) }
</script>

<template>
  <div class="detail-record" :class="{'detail-stacked':stacked}" :data-spec="p.specId"
    :style="{'--stock-header':headerHeight+'px'}">
    <div ref="header" class="detail-head" data-overview>
      <div class="detail-identity">
        <div class="detail-product">
          <slot name="back"/>
          <img :src="p.image" :alt="p.name" width="68" height="68" draggable="false"/>
          <div>
            <div class="detail-title"><h1>{{p.name}}</h1><span>{{p.spec}}</span></div>
            <div class="detail-ids">
              <span>商品ID：{{p.productId}}<ProductIdCopy v-if="p.productId" kind="商品" :value="p.productId"/></span>
              <span>规格ID：{{p.specId}}<ProductIdCopy v-if="p.specId" kind="规格" :value="p.specId"/></span>
            </div>
          </div>
        </div>
        <div class="detail-balances">
          <dl class="detail-balance">
            <div><dt>总库存</dt><dd data-balance="total">{{info.balance.total}}</dd></div>
            <div><dt>锁定库存</dt><dd data-balance="held">{{info.balance.locked}}</dd></div>
            <div><dt>可售库存</dt><dd data-balance="available" :class="{'detail-zero':!info.balance.available}">{{info.balance.available}}</dd></div>
          </dl>
          <div class="detail-split">
            <span v-for="type in stockTypes" :key="type"><PurchaseStatus :type="type"/> <span data-split>{{count(p,b=>b.stockType===type)}}</span></span>
          </div>
        </div>
      </div>
      <nav aria-label="库存详情导航" class="detail-nav">
        <THeadMenu :value="active" @change="switchArea">
          <t-menu-item v-for="item in sections" :key="item.key" :data-section="item.key" :value="item.key"
            :aria-current="active===item.key?'page':undefined">
            <template v-if="width>=744" #icon><component :is="icons[item.key]"/></template>
            {{item.label}}
          </t-menu-item>
          <template v-if="!stacked && active!=='history'" #operations><slot name="actions"/></template>
        </THeadMenu>
        <div v-if="stacked && active!=='history'" class="detail-toolbar"><slot name="actions"/></div>
      </nav>
    </div>
    <div class="detail-workarea">
      <div ref="panel" class="detail-panel" :data-current="active" :aria-label="sections.find(s=>s.key===active)?.label">
        <component :is="sectionComponents[active]" :compact="compact" :narrow="narrowTable"/>
      </div>
    </div>
  </div>
</template>
