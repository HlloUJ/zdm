<script setup lang="ts">
import { computed, ref } from 'vue'
import { Text as TText, Title as TTitle } from 'tdesign-vue-next'
import { BuildingIcon } from 'tdesign-icons-vue-next'
import { AdminDetailPage } from '@/components/foundation'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import DistributionTable from './DistributionTable.vue'
import HeldOrders from './HeldOrders.vue'
import GroupedHolds from './GroupedHolds.vue'
import LocationAddress from './LocationAddress.vue'
import { sumHeld, type Detail } from './detail'
import './detail.css'

const props=defineProps<{ info: Detail; design:number; narrow?:boolean }>()
const p=computed(()=>props.info.product)
const drawer=computed(()=>props.design===5)
const selected=ref('')
const siteName=ref('')
const site=computed(()=>props.info.sites.find(s=>s.name===siteName.value) ?? props.info.sites[0])
const position=computed(()=>props.info.positions.find(s=>s.key===selected.value))
const visibleOrders=computed(()=>{
  if (props.design===3) return site.value?.orders ?? []
  return selected.value ? props.info.orders.filter(o=>o.position.key===selected.value) : props.info.orders
})
const orderSection=ref<HTMLElement>()
function inspect(key:string) {
  selected.value=key
  if (key) orderSection.value?.scrollIntoView({block:'nearest'})
}
const siteSummary=computed(()=>site.value ? [
  {label:'总库存',value:site.value.total},
  {label:'锁定库存',value:site.value.locked},
  {label:'可售库存',key:'sale',value:site.value.available},
] : [])
</script>

<template>
  <div class="detail-record" :data-design="design" :data-spec="p.specId">
    <div class="detail-identity">
      <div class="detail-product">
        <img :src="p.image" :alt="p.name" width="68" height="68" draggable="false"/>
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
    <t-divider/>

    <template v-if="!info.positions.length">
      <t-empty description="该规格暂无库存，也没有锁定订单"/>
    </template>

    <template v-else-if="design===2">
      <section v-for="s in info.sites" :key="s.name" class="detail-section" :data-location="s.name">
        <div class="detail-heading">
          <div class="detail-site-name"><BuildingIcon size="20px"/><TTitle level="h5">{{s.name}}</TTitle>
            <LocationAddress :position="s.positions[0]"/>
          </div>
          <div class="site-totals">
            <span>总库存 <TText>{{s.total}}</TText></span>
            <span>锁定库存 <TText>{{s.locked}}</TText></span>
            <span>可售库存 <TText :theme="s.available===0?'warning':undefined">{{s.available}}</TText></span>
          </div>
        </div>
        <GroupedHolds :narrow="narrow" :detail="info" :site="s"/>
      </section>
    </template>

    <div v-else-if="design===3 && site" class="detail-warehouse-layout">
      <div class="detail-site-panel">
        <div class="detail-site-pick">
          <div class="detail-heading"><TTitle level="h5">存放仓库</TTitle><span class="detail-muted">{{info.sites.length}} 个</span></div>
          <t-menu width="100%" :value="site.name" aria-label="选择存放仓库" @change="siteName=String($event)">
            <t-menu-item v-for="s in info.sites" :key="s.name" :value="s.name" :data-warehouse="s.name">
              <template #icon><BuildingIcon/></template>{{s.name}}
            </t-menu-item>
          </t-menu>
        </div>
        <div class="detail-site-summary">
          <AdminDetailPage embedded title="本仓库存" :column="1" :items="siteSummary">
            <template #sale><TText :theme="site.available===0?'warning':undefined">{{site.available}}</TText></template>
          </AdminDetailPage>
        </div>
      </div>
      <div class="detail-site-content" :data-location="site.name">
        <section class="detail-section">
          <div class="detail-heading"><TTitle level="h5">{{site.name}}</TTitle><LocationAddress :position="site.positions[0]"/></div>
          <DistributionTable :rows="site.positions" single />
        </section>
        <section class="detail-section">
          <div class="detail-heading"><TTitle level="h5">本仓锁定订单</TTitle>
            <span v-if="visibleOrders.length" class="detail-muted">{{visibleOrders.length}} 笔，锁定 {{sumHeld(visibleOrders)}}</span>
          </div>
          <HeldOrders :narrow="narrow" v-if="visibleOrders.length" :orders="visibleOrders" single/>
          <t-empty v-else description="本仓暂无锁定订单"/>
        </section>
      </div>
    </div>

    <template v-else>
      <section v-if="design===4" class="detail-section">
        <div class="detail-heading"><TTitle level="h5">订单负责人</TTitle>
          <span v-if="info.orders.length" class="detail-muted">{{info.orders.length}} 笔订单，锁定 {{info.balance.locked}}</span>
        </div>
        <GroupedHolds :narrow="narrow" v-if="info.orders.length" :detail="info"/>
        <t-empty v-else description="暂无锁定订单"/>
      </section>
      <section class="detail-section">
        <div class="detail-heading">
          <TTitle level="h5">库存分布</TTitle><span class="detail-muted">{{info.sites.length}} 个仓库</span>
        </div>
        <DistributionTable :rows="info.positions" :compact="drawer || narrow" :filter="design===1 && !!info.orders.length"
          :selected="selected" @choose="inspect"/>
      </section>
      <section v-if="design!==4" ref="orderSection" class="detail-section" data-order-section>
        <div class="detail-heading">
          <TTitle level="h5">锁定订单</TTitle>
          <span v-if="position" data-scope>{{position.warehouse}} · {{position.owner}}</span>
          <span v-if="visibleOrders.length" class="detail-muted">{{visibleOrders.length}} 笔，锁定 {{sumHeld(visibleOrders)}}</span>
          <t-link v-if="position" theme="primary" href="#" @click.prevent="inspect('')">全部订单</t-link>
        </div>
        <HeldOrders :narrow="narrow" v-if="visibleOrders.length" :orders="visibleOrders" :compact="drawer"/>
        <t-empty v-else description="暂无锁定订单"/>
      </section>
    </template>
  </div>
</template>
