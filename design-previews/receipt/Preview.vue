<script setup lang="ts">
import {computed,ref,nextTick,onMounted} from 'vue';
import {MessagePlugin} from 'tdesign-vue-next';
import AdminBrand from '@/components/AdminBrand.vue';
import SalesOrderList from '@/pages/order/prototype/SalesOrderList.vue';
import AdminFormDialog from '@/components/foundation/official/AdminFormDialog.vue';
import {buttonTheme} from '@/components/foundation/actions/buttonFunctions';
import {operationConfirmation,confirmationText} from '@/components/foundation/actions/confirmation';
import {adminMenuEntries} from '@/services/adminPermissions';
import {statuses} from '@/pages/order/status';
import OrderSummary from './OrderSummary.vue';
import Payment from './Payment.vue';
import {filters,rows as samples,money,paymentNames,withMoreGoods} from './data';
import ReceiptDialog from './ReceiptDialog.vue';

const plan=Number(document.body.dataset.plan);
const rows=plan===1?[samples[0],withMoreGoods(samples[1])]:samples;
const demo=ref(true);
const visible=ref(true);
const order=ref(rows[0]);
const confirmation=operationConfirmation('登记收款');
const tabs=statuses.map((s,i)=>({...s,label:s.label+'（'+(i===1?2:0)+'）'}));
const initial=()=>({amount:'5000.00',nature:'进度款',method:'微信',at:'2026-12-18 15:36:00',remark:''});
const form=ref(initial());
const disabled=computed(()=>!form.value.at || !form.value.method || !form.value.nature ||
  !(Number(form.value.amount)>0 && Number(form.value.amount)<=order.value.outstanding));
onMounted(()=>{
  if(plan===4) document.querySelector('.embedded')?.scrollIntoView({block:'nearest'});
});
function show(id:string) {
  demo.value=false;
  order.value=rows.find(o=>o.id===id)!;
  form.value={...initial(),amount:'',method:'',nature:''};
  visible.value=true;
  if(plan===4) nextTick(()=>document.querySelector('.embedded')?.scrollIntoView({block:'nearest'}));
}
function submit(){
  if(disabled.value) return;
  visible.value=false;
  MessagePlugin.success('模拟登记成功 · '+order.value.number+' · '+money(Number(form.value.amount))+'（未入账）');
}
</script>
<template>
  <div class="admin-layout">
    <header class="top-nav" inert>
      <div class="brand identity-brand"><AdminBrand/></div>
      <div class="demo-store"><t-icon name="shop" size="20px"/>西湖店</div>
      <div class="demo-user"><t-avatar size="small">陈</t-avatar>陈佳<t-icon name="chevron-down"/></div>
    </header>
    <div class="admin-shell">
      <aside class="side-nav" inert>
        <t-menu value="/store/order-management/sales" class="menu" :expanded="['store-order-management']">
          <template v-for="entry in adminMenuEntries.slice(0,5)" :key="entry.label">
            <t-menu-item v-if="'path' in entry" :value="entry.path" class="menu-level-one-item">
              <template #icon><t-icon :name="entry.icon"/></template>{{entry.label}}
            </t-menu-item>
            <t-submenu v-else :value="entry.value" :title="entry.label" class="menu-level-one">
              <template #icon><t-icon :name="entry.icon"/></template>
              <t-menu-item v-for="child in entry.children" :key="child.label" :value="child.path">{{child.label}}</t-menu-item>
            </t-submenu>
          </template>
        </t-menu>
      </aside>
      <main class="page sales-order-page">
        <section v-if="plan===5 && visible" class="whole">
          <div class="whole-head"><h2>登记收款</h2><t-button variant="text" :theme="buttonTheme('back')" @click="visible=false">返回列表</t-button></div>
          <div class="whole-body">
            <OrderSummary :order="order" :plan="plan"/>
            <t-form :data="form" colon label-width="100px" class="zdm-admin-single-form">
              <Payment v-model="form" :plan="plan" :order="order"/>
              <div class="actions"><t-button variant="outline" theme="default" @click="visible=false">取消</t-button>
                <t-button :theme="buttonTheme('save')" :disabled="disabled" @click="submit">{{confirmationText(confirmation)}}</t-button></div>
            </t-form>
          </div>
        </section>
        <SalesOrderList v-else :rows="rows" :tabs="tabs" active-tab="confirmed" :can="()=>true" :filters="filters" :filter-values="{}"
          :loading="false" error="" :expanded-order-ids="[]" :pagination="{current:1,pageSize:10,total:2}" @receipt="show">
          <template #receipt="{order:row}">
            <section v-if="plan===4 && visible && row.id===order.id" class="embedded">
              <div class="inline-head"><h3>登记收款</h3><span>{{order.address}}</span>
                <span>{{order.lines.map(l=>l.name+' × '+l.quantity).join('　')}}</span></div>
              <t-form :data="form" colon label-width="100px" class="zdm-admin-single-form">
                <Payment v-model="form" :plan="plan" :order="order"/>
                <div class="actions"><t-button variant="outline" theme="default" @click="visible=false">取消</t-button>
                  <t-button :theme="buttonTheme('save')" :disabled="disabled" @click="submit">{{confirmationText(confirmation)}}</t-button></div>
              </t-form>
            </section>
          </template>
        </SalesOrderList>
      </main>
    </div>
  </div>
  <ReceiptDialog v-if="plan===1 && visible" v-model:visible="visible" :order="order" :demo="demo" :names="paymentNames"/>
  <AdminFormDialog v-if="plan===2" v-model:visible="visible" header="登记收款" :data="form" width="480px"
    form-layout="single-column" confirm-function="save" :confirmation="confirmation"
    :confirm-btn="{disabled}" :close-on-overlay-click="false" destroy-on-close @confirm="submit">
    <div class="stack zdm-admin-single-form">
      <OrderSummary :order="order" :plan="plan"/>
      <Payment v-model="form" :order="order" :plan="plan"/>
    </div>
  </AdminFormDialog>
  <t-drawer v-if="plan===3" v-model:visible="visible" header="登记收款" size="540px" :close-on-overlay-click="false"
    destroy-on-close :confirm-btn="{content:confirmationText(confirmation),theme:buttonTheme('save'),disabled}" @confirm="submit">
    <OrderSummary :order="order" :plan="plan"/>
    <t-form :data="form" colon label-width="100px" class="zdm-admin-single-form">
      <Payment v-model="form" :order="order" :plan="plan"/>
    </t-form>
  </t-drawer>
</template>
