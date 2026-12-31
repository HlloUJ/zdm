<script setup lang="ts">
import {computed, nextTick, ref} from 'vue'
import {Checkbox as TCheckbox, Steps as TSteps, StepItem as TStepItem, Textarea as TTextarea} from 'tdesign-vue-next'
import {AddIcon, ArrowRightIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon, ErrorTriangleFilledIcon, EditIcon} from 'tdesign-icons-vue-next'
import {AdminFormDialog} from '@/components/foundation'
import {lookup} from '../receipt/locations'
import {amount, incomplete, selected, subtotal, useReceiptBatch, type ReceiptRow} from './receiptBatch'
import {count, own, external, type Sku} from './stock'
import type {Destination, Inbound} from './receive'
import Product from './Product.vue'
import PurchaseStatus from './PurchaseStatus.vue'
import Amounts from './inbound/Amounts.vue'
import NewSite from './inbound/NewSite.vue'
import SiteTitle from './inbound/SiteTitle.vue'
import './inbound/inbound.css'

const props=defineProps<{product:Sku;variant:string;sample?:string}>()
const emit=defineEmits<{save:[entries:Inbound[]];close:[]}>()
const variant=['01','02','03','04','05'].includes(props.variant)?props.variant:'01'
const mixed=props.sample==='mixed'
const stepped=variant==='04'
const choosing=ref(stepped && !mixed)
const {rows,active,current,draft,chosen,paid,unpaid,sum,missing,overflow,hasUnpaid,add,remove,receipts}=
  useReceiptBatch(props.product,mixed,stepped)
const exampleAddress=ref(props.sample==='address')
const adding=ref(!rows.value.length || exampleAddress.value)
const attempted=ref(false)
const total=computed(()=>count(props.product))
const root=ref<HTMLElement>()
const widths:Record<string,number>={'01':1024,'02':906,'03':860,'04':960,'05':980}
const heading=computed(()=>stepped && !choosing.value?'入库明细':variant==='05'?'登记入库':'存储地点')
const nextSite=computed(()=>rows.value.find(row=>row!==current.value && !selected(row)))
const emptyError=computed(()=>attempted.value && !chosen.value.length)
const after=computed(()=>!overflow.value && sum.value>0)

function cancelAdd(){
  if(!rows.value.length) return emit('close')
  adding.value=false
  exampleAddress.value=false
}
async function reveal(selector:string,center=false){
  await nextTick()
  root.value?.querySelector<HTMLElement>(selector)?.scrollIntoView({block:center?'center':'nearest'})
}
function include(destination:Destination){
  add(destination)
  adding.value=false
  exampleAddress.value=false
  attempted.value=false
  reveal('[data-row="'+active.value+'"]')
}
function discard(row:ReceiptRow){
  remove(row)
  if(!rows.value.length) adding.value=true
}
function choose(activeId:number){
  active.value=activeId
  reveal('[data-editor]')
}
function back(){
  attempted.value=false
  choosing.value=true
}
let saved=false
function submit(){
  if(saved) return
  attempted.value=true
  if(!chosen.value.length) return void reveal('[role=alert]',true)
  if(choosing.value) {
    choosing.value=false
    attempted.value=false
    reveal('[data-editor]')
    return
  }
  if(missing.value) active.value=missing.value.id
  const entries=receipts()
  if(!entries.length) return void reveal('.inbound-error[role="alert"]',true)
  saved=true
  emit('save',entries)
}
</script>

<template>
  <NewSite v-if="adding" :product="product" :rows="rows" :comparison-variant="variant" :example="exampleAddress" @close="cancelAdd" @add="include"/>
  <AdminFormDialog v-else :visible="true" header="入库" :data="draft" confirm-function="save"
    :confirmation="choosing?{kind:'navigation',action:'select-category'}:{kind:'form',mode:'edit'}"
    close-on-overlay-click :dialog-style="{maxHeight:'calc(100vh - 52px)',display:'flex',flexDirection:'column'}"
    :width="'min('+widths[variant]+'px, 94vw)'" form-layout="custom" :label-width="64"
    dialog-class-name="receipt-dialog inbound-dialog" @confirm="submit" @close="emit('close')">
    <section ref="root" class="inbound" :data-variant="variant">
      <div class="receipt-product">
        <Product :p="product" details/>
        <div class="receipt-total" aria-live="polite">
          <span>{{after?'入库前后总库存':'当前总库存'}}</span>
          <div><b data-before>{{total}}</b><template v-if="after"><ArrowRightIcon/><b data-after>{{total+sum}}</b></template>{{product.unit}}</div>
        </div>
      </div>
      <TSteps v-if="stepped" :current="choosing?0:1" class="inbound-steps">
        <TStepItem title="选择地点"/><TStepItem title="填写入库信息"/>
      </TSteps>
      <div class="batch-bar">
        <strong>{{heading}}</strong>
        <span v-if="choosing" class="muted">已选 {{chosen.length}} 处</span>
        <span v-else class="muted">同一地点可同时入库已购买和未购买的商品</span>
        <t-link v-if="stepped && !choosing" theme="primary" href="#" data-back @click.prevent="back">重新选择地点</t-link>
        <t-link v-else theme="primary" href="#" data-add-site @click.prevent="adding=true">
          <template #prefix-icon><AddIcon/></template>新增地点
        </t-link>
      </div>

      <div v-if="variant==='01'" class="site-grid">
        <section v-for="row in rows" :key="row.id" class="inbound-card" :data-row="row.id"
          :class="{picked:selected(row),invalid:attempted && (selected(row)||row.added) && incomplete(row)}">
          <div class="site-head">
            <SiteTitle :row="row"/>
            <button v-if="row.added" type="button" class="dismiss" data-remove-site :aria-label="'移除'+row.name" @click="discard(row)"><CloseIcon/></button>
          </div>
          <Amounts :row="row" :attempted="attempted" :required="!!row.added"/>
        </section>
      </div>

      <div v-else-if="variant==='02'" class="split-view">
        <nav aria-label="存储地点">
          <button v-for="row in rows" :key="row.id" type="button" :data-row="row.id" :aria-pressed="active===row.id"
            @click="choose(row.id)">
            <span>{{row.name}}<small>{{row.added?'新增地点':row.place}} · 库存 {{row.total}}</small></span>
            <span v-if="attempted && incomplete(row) && chosen.includes(row)" class="inbound-error">待填写</span>
            <b v-else-if="subtotal(row)">+{{subtotal(row)}}</b><ChevronRightIcon v-else/>
          </button>
        </nav>
        <section v-if="current" class="site-detail">
          <div class="site-head">
            <SiteTitle :row="current"/>
            <t-link v-if="current.added" data-remove-site href="#" @click.prevent="discard(current)">移除</t-link>
          </div>
          <Amounts :key="current.id" :row="current" :attempted="attempted" :required="!!current.added" expanded/>
        </section>
      </div>

      <div v-else-if="variant==='03'" class="inbound-folds">
        <section v-for="row of rows" :key="row.id" :data-row="row.id" :class="{open:active===row.id}">
          <div class="site-head">
            <button type="button" :aria-expanded="active===row.id" @click="active=active===row.id?undefined:row.id">
              <ChevronDownIcon v-if="active===row.id"/><ChevronRightIcon v-else/>
              <SiteTitle :row="row" :hide-address="active!==row.id" hide-stock/>
              <span v-if="active!==row.id && subtotal(row)" class="mini-sum">
                <span v-if="amount(row.paid)"><PurchaseStatus :type="own"/> {{amount(row.paid)}}</span>
                <span v-if="amount(row.unpaid)"><PurchaseStatus :type="external"/> {{amount(row.unpaid)}}</span>
              </span>
              <span v-if="attempted && incomplete(row) && chosen.includes(row)" class="inbound-error">待填写</span>
              <span class="fold-stock">库存 {{row.total}} <template v-if="subtotal(row) && !overflow"><ArrowRightIcon/><b>{{row.total+subtotal(row)}}</b></template></span>
            </button>
            <button v-if="row.added" type="button" data-remove-site class="dismiss" :aria-label="'移除'+row.name" @click="discard(row)"><CloseIcon/></button>
          </div>
          <Amounts v-if="active===row.id" :row="row" :attempted="attempted" :required="!!row.added"/>
        </section>
      </div>

      <template v-else-if="stepped">
        <div v-if="choosing" class="site-options">
          <div v-for="row of rows" :key="row.id" :data-row="row.id" :class="{picked:row.included}">
            <TCheckbox v-model="row.included" :aria-label="row.name"><SiteTitle :row="row" :hide-changes="!row.included"/></TCheckbox>
            <button v-if="row.added" type="button" data-remove-site class="dismiss" :aria-label="'移除'+row.name" @click="discard(row)"><CloseIcon/></button>
          </div>
        </div>
        <div v-else class="site-matrix">
          <div v-for="row in chosen" :key="row.id" :data-row="row.id">
            <SiteTitle :row="row"/>
            <Amounts :row="row" :attempted="attempted" required/>
          </div>
        </div>
      </template>

      <div v-else class="register">
        <section v-if="current" class="entry-pane">
          <t-select :value="current.id" data-register filterable placeholder="请选择存储地点" aria-label="存储地点"
            :options="rows.map(row=>({value:row.id,label:row.name+(row.added?'（新增）':'')}))" @change="choose(Number($event))"/>
          <div class="entry-address">{{current.address}}</div>
          <Amounts :key="current.id" :row="current" :attempted="attempted" :required="!!current.added" expanded/>
          <div class="line-count">地点库存 <b>{{current.total}}</b><ArrowRightIcon/><b>{{overflow?'—':current.total+subtotal(current)}}</b>
            <t-link v-if="nextSite" href="#" theme="primary"
              @click.prevent="choose(nextSite.id)">继续登记<ChevronRightIcon/></t-link>
          </div>
        </section>
        <aside aria-label="本次入库">
          <strong>本次入库</strong><span class="muted"> {{chosen.length}} 处</span>
          <div v-if="!chosen.length" class="no-entries">填写入库数量后，明细会显示在这里</div>
          <section v-for="row in chosen" :key="row.id" :data-row="row.id" :class="{editing:row.id===active}">
            <div class="site-head">
              <button type="button" class="jump-site" :aria-label="'编辑'+row.name" @click="choose(row.id)">{{row.name}}<EditIcon/></button>
              <b>{{subtotal(row)}} {{product.unit}}</b>
              <button type="button" class="dismiss" data-remove-site :aria-label="'移除'+row.name" @click="discard(row)"><CloseIcon/></button>
            </div>
            <div class="mini-sum">
              <span v-if="row.paid.selected"><PurchaseStatus :type="own"/> {{amount(row.paid)}}</span>
              <span v-if="row.unpaid.selected"><PurchaseStatus :type="external"/> {{amount(row.unpaid)}} {{lookup(row.provider)?.name}}</span>
              <span v-if="incomplete(row)" class="muted">待填写</span>
            </div>
          </section>
        </aside>
      </div>

      <div v-if="emptyError" role="alert" class="inbound-error">{{choosing?'请选择或新增入库地点':'请至少选择一处地点并填写入库数量'}}</div>
      <template v-if="!choosing">
        <div v-if="hasUnpaid" id="purchase-warning" class="inbound-warning">
          <ErrorTriangleFilledIcon/>请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。
        </div>
        <div class="batch-summary" data-receipt-summary aria-live="polite">
          <span>已选 {{chosen.length}} 处</span>
          <span><PurchaseStatus :type="own"/> {{paid}}</span><span><PurchaseStatus :type="external"/> {{unpaid}}</span>
          <span v-if="overflow" class="inbound-error" role="alert">数量过大，请核对后再填写</span>
          <span v-else>合计入库 <strong>{{sum}}</strong> {{product.unit}}</span>
        </div>
        <t-form-item label="备注" name="note" class="batch-note">
          <TTextarea v-model="draft.note" :maxlength="200" :autosize="{minRows:1,maxRows:4}" placeholder="请输入备注"/>
        </t-form-item>
      </template>
    </section>
  </AdminFormDialog>
</template>
