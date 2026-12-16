<script setup lang="ts">
import {ref,computed} from 'vue';
import {SearchIcon, CheckCircleFilledIcon} from 'tdesign-icons-vue-next';
import CashierBrand from '@/pages/order/sales/CashierBrand.vue';
import CatalogSearchResults from '@/pages/order/sales/cashier/CatalogSearchResults.vue';
import BundleOrderPanel from '@/pages/order/sales/cashier/BundleOrderPanel.vue';
import {money} from '@/pages/order/sales/cashier/model';
import {checkoutFields,compact,lines,products,ids,note,owner,total,count} from './order';
import Goods from './Goods.vue';
import Contact from './Contact.vue';
import './layout.css';

const plan=Number(new URLSearchParams(location.search).get('plan')) || 1;
const modal=plan===1 || plan===3;
const review=ref(true);
const contact=ref<InstanceType<typeof Contact>>();
async function confirmCheckout(){
  if(!checkoutFields || await contact.value?.validateCheckout()) done.value=true;
}
const done=ref(false);
const version=ref(0);
const embed=computed(()=>plan===4 && review.value);
const keyword=ref('');
const results=computed(()=>products.filter(p=>p.name.includes(keyword.value.trim())));
function exit(){ location.href='index.html#'+String(plan).padStart(2,'0'); }
window.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||document.querySelector('.t-popup--is-visible .t-select__dropdown'))return;
  if(!done.value && !(modal && review.value))exit();
},{capture:true});
function again(){done.value=false;version.value++;review.value=false;keyword.value='';}
</script>
<template>
  <main class="cashier" :class="'plan'+plan">
    <header class="cashier-header">
      <h1 class="cashier-header__brand"><CashierBrand/></h1>
      <div class="cashier-header__actions"><t-button theme="default" variant="text" size="large" @click="exit">退出（或按ESC键）</t-button></div>
    </header>
    <div class="cashier__body">
      <div v-show="modal || !review || embed" class="ds-workspace cashier__bundle-workspace" :class="{triple:embed}">
        <section class="ds-pane ds-catalog-pane" aria-label="待选商品">
          <div class="catalog-controls">
            <t-input v-model="keyword" size="large" clearable placeholder="搜索商品名称">
              <template #prefix-icon><SearchIcon /></template>
            </t-input>
          </div>
          <div class="ds-drop-surface"><div class="ds-scroll ds-catalog-scroll">
            <CatalogSearchResults :products="results" :pairings="[]" :order-spec-ids="ids" :can-add-spec="()=>false"/>
            <div v-if="!results.length" class="catalog-empty">未找到商品</div>
          </div></div>
        </section>
        <BundleOrderPanel v-if="!embed" :lines="lines" :total="total" :order-note="checkoutFields ? '' : note" :drop-active="false" :incoming="false" @review="review=true">
          <template v-if="!checkoutFields" #owner><span class="owner-caption">订单负责人：{{owner}}</span></template>
        </BundleOrderPanel>
        <section v-show="embed" v-if="plan===4" class="sheet fourth">
          <Goods foot/>
        </section>
        <section v-show="embed" v-if="plan===4" class="sheet fourth">
          <Contact :key="version" :plan="plan"/>
          <div class="buttons">
            <t-button size="large" theme="default" @click="review=false">返回选品</t-button>
            <t-button size="large" class="confirm" @click="done=true">确认下单</t-button>
          </div>
        </section>
      </div>
      <t-dialog v-if="modal" v-model:visible="review" :destroy-on-close="false" header="核对订单" placement="center"
        width="min(1096px, 94vw)" dialog-class-name="checkout" :close-on-overlay-click="false">
        <div class="split" :class="{quick:plan===3}">
          <Goods/><Contact :plan="plan" :key="version"/>
        </div>
        <template #footer>
          <div class="checkout-foot">
            <div class="amount">订单总价<strong>{{money(total)}}</strong></div>
            <div class="buttons"><t-button theme="default" size="large" @click="review=false">返回选品</t-button>
            <t-button size="large" class="confirm" @click="done=true">确认下单</t-button></div>
          </div>
        </template>
      </t-dialog>
      <section v-if="!modal && plan!==4" v-show="review" class="full" :class="{wide:plan===5,combined:plan===6 || compact,compact}">
        <div class="sheet entry"><Contact ref="contact" :key="version" :plan="plan"/></div>
        <div class="sheet summary"><Goods :table="plan===5" /></div>
        <div class="sheet checkout-foot">
          <div v-if="plan===7" class="cashier-order-summary">
            <div class="cashier-order-summary__label">订单总价<span class="bo-meta">数量合计 {{count}} 件</span></div>
            <output class="number">{{money(total)}}</output>
          </div>
          <div v-else class="amount">订单总价<strong>{{money(total)}}</strong><span v-if="plan!==6 && !compact">数量合计 {{count}} 件</span></div>
          <div class="buttons"><t-button size="large" theme="default" @click="review=false">返回选品</t-button>
          <t-button size="large" class="confirm" @click="confirmCheckout">确认下单</t-button></div>
        </div>
      </section>
    </div>
    <t-dialog v-model:visible="done" header="模拟下单" placement="center" :footer="false">
      <div class="success"><CheckCircleFilledIcon/><h3>订单创建成功</h3>
      <p>仅供设计预览，未提交真实订单</p>
      <t-button @click="again">返回模拟选品</t-button></div>
    </t-dialog>
  </main>
</template>
