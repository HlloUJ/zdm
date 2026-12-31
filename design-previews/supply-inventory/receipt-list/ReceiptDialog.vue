<script setup lang="ts">
import {computed,h,nextTick,onBeforeUnmount,ref} from 'vue'
import {Checkbox as TCheckbox, Textarea as TTextarea, type PrimaryTableCol} from 'tdesign-vue-next'
import {AddIcon, ArrowRightIcon, CloseIcon, ErrorTriangleFilledIcon, LocationIcon, MinusCircleIcon} from 'tdesign-icons-vue-next'
import {AdminFormDialog} from '@/components/foundation'
import Product from '../simple/Product.vue'
import PurchaseStatus from '../simple/PurchaseStatus.vue'
import NewSite from '../simple/inbound/NewSite.vue'
import Amounts from '../simple/inbound/Amounts.vue'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import {lookup} from '../receipt/locations'
import {count,own,external,type Sku} from '../simple/stock'
import {useReceiptBatch,amount,clearRow,incomplete,selected,selectPart,subtotal,type ReceiptRow} from '../simple/receiptBatch'
import type {Destination,Inbound} from '../simple/receive'
import Quantity from './Quantity.vue'

const props=defineProps<{variant:string;sample?:string;product:Sku}>()
const emit=defineEmits<{close:[];save:[entries:Inbound[]]}>()
const v=props.variant
const direct=v==='06',lines=v==='07',modes=v==='08',selectFirst=v==='09',floating=v==='10'
const {rows,chosen,draft,sum,paid,unpaid,missing,overflow,hasUnpaid,add,remove,active,receipts}=
  useReceiptBatch(props.product,props.sample==='mixed',!floating)
const exampleAddress=ref(props.sample==='address')
const adding=ref(exampleAddress.value || !rows.value.length)
const base=computed(()=>count(props.product))
const attempted=ref(false)
const panel=ref<HTMLElement>()
const editing=ref<number>()
const width=direct?1112:lines?1136:modes?1192:selectFirst?980:948
const narrow=window.matchMedia('(max-width: 990px)')
const small=ref(narrow.matches)
const syncSize=()=>small.value=narrow.matches
narrow.addEventListener('change',syncSize)
onBeforeUnmount(()=>narrow.removeEventListener('change',syncSize))
type Kind='paid'|'unpaid'
const kinds:Kind[]=['paid','unpaid']
const label=(key:Kind)=>key==='paid'?'已购买':'未购买'
const status=(key:Kind)=>key==='paid'?own:external
const other=(key:Kind)=>key==='paid'?'unpaid':'paid'
const states=(row:ReceiptRow)=>kinds.filter(key=>row[key].selected)
const mode=(row:ReceiptRow)=>row.paid.selected && row.unpaid.selected?'both':states(row)[0]||''
const currentRows=computed(()=>selectFirst?chosen.value:rows.value)
const inputError=(row:ReceiptRow)=>row.included && attempted.value && !selected(row)
function check(row:ReceiptRow,on:boolean){
  if(!on) clearRow(row)
  else row.included=true
}
function choose(row:ReceiptRow,state:Kind|'both'){
  row.included=true
  for(const key of kinds) selectPart(row[key],state==='both'||key===state)
  if(!row.unpaid.selected) row.provider=''
}
function drop(row:ReceiptRow,key:Kind) {
  selectPart(row[key],false)
  if(key==='unpaid') row.provider=''
  if(!selected(row)) row.included=false
}
function toggleAll(on:boolean){
  rows.value.forEach(row=>check(row,on))
}
async function reveal(selector:string) {
  await nextTick()
  panel.value?.querySelector<HTMLElement>(selector)?.scrollIntoView({block:'nearest'})
}
function startAdd(){
  editing.value=undefined
  adding.value=true
}
function finishAdd(destination:Destination){
  add(destination)
  adding.value=false
  exampleAddress.value=false
  attempted.value=false
  reveal('[data-site-id="'+active.value+'"]')
  if(floating) editing.value=active.value
}
function closeAdd(){
  if(!rows.value.length) return emit('close')
  adding.value=false
  exampleAddress.value=false
}
function discard(row:ReceiptRow){
  remove(row)
  if(!rows.value.length) adding.value=true
}
function finishEdit(row:ReceiptRow) {
  if(selected(row) && incomplete(row)) {
    attempted.value=true
    return
  }
  row.included=selected(row)
  editing.value=undefined
}
function submit(){
  attempted.value=true
  const entries=receipts()
  if(entries.length) return emit('save',entries)
  if(missing.value){
    if(floating) editing.value=missing.value.id
    reveal('[data-site-id="'+missing.value.id+'"]')
  }else reveal('.list-error')
}

const stockTitle=(key:Kind)=>()=>h('span',{class:'receipt-head-status'},[h(PurchaseStatus,{type:status(key)}),'入库'])
function locationTitle(){
  return h('div',{class:'location-label'},[
    direct||lines ? h(TCheckbox,{'aria-label':'全选地点',checked:chosen.value.length===rows.value.length,
      indeterminate:!!chosen.value.length && chosen.value.length<rows.value.length,onChange:(value:boolean)=>toggleAll(value)}):null,
    '存储地点',
  ])
}
const columns=computed<PrimaryTableCol[]>(()=>{
  const site={colKey:'location',title:locationTitle,width:small.value?(direct?'46%':'42%'):undefined}
  const current={colKey:'total',title:'当前库存',align:'right' as const,width:84}
  const after={colKey:'after',title:'入库后库存',align:'right' as const,width:102}
  const both={colKey:'stock',title:'库存前后',align:'right' as const,width:104}
  const provider={colKey:'supplier',title:'供货方',width:202}
  if(small.value) {
    if(direct) return [site,{colKey:'paid',title:stockTitle('paid')},{colKey:'unpaid',title:stockTitle('unpaid')}]
    if(lines) return [site,{colKey:'line',title:'装点猫购买',width:'32%'},{colKey:'lineQty',title:'入库数量'}]
    if(modes) return [site,{colKey:'mode',title:'装点猫购买',width:'30%'},{colKey:'modeQty',title:'入库数量'}]
    if(floating) return [site,{colKey:'amounts',title:'本次入库'},{colKey:'adjust',title:'操作',width:56}]
    return [site,{colKey:'pair',title:'本次入库数量'}]
  }
  if(direct) return [site,current,{colKey:'paid',title:stockTitle('paid'),width:136},
    {colKey:'unpaid',title:stockTitle('unpaid'),width:136},provider,after]
  if(lines) return [site,current,{colKey:'line',title:'装点猫购买',width:164},
    {colKey:'lineQty',title:'入库数量',width:148},provider,after]
  if(modes) return [site,{colKey:'mode',title:'装点猫购买',width:286},
    {colKey:'modeQty',title:'入库数量',width:192},provider,both]
  if(selectFirst) return [site,{colKey:'pair',title:'本次入库数量',width:432},both]
  return [site,current,{colKey:'amounts',title:'本次入库',width:266},after,
    {colKey:'adjust',title:'操作',width:82,align:'center' as const}]
})
</script>

<template>
  <NewSite v-if="adding" :product="product" :rows="rows" :example="exampleAddress" @add="finishAdd" @close="closeAdd"/>
  <AdminFormDialog v-else :visible="true" header="入库" :data="draft" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" close-on-overlay-click
    :width="'min('+width+'px,94vw)'" :dialog-style="{display:'flex',flexDirection:'column',maxHeight:'calc(100vh - 52px)'}"
    dialog-class-name="receipt-dialog list-dialog" form-layout="custom" :label-width="64"
    @close="emit('close')" @confirm="submit">
    <section ref="panel" :data-layout="v" class="receipt-list">
      <header>
        <Product :p="product" details/>
        <div class="list-total">
          <span>{{sum&&!overflow?'入库前后总库存':'当前总库存'}}</span>
          <div><b>{{base}}</b><template v-if="sum&&!overflow"><ArrowRightIcon/><b data-after>{{base+sum}}</b></template>{{product.unit}}</div>
        </div>
      </header>
      <div v-if="selectFirst" class="choose-sites">
        <div class="site-picker-head">
          <strong>存储地点</strong>
          <t-link theme="primary" data-add-site href="#" @click.prevent="startAdd"><AddIcon/>新增地点</t-link>
        </div>
        <div class="site-picker">
          <TCheckbox v-for="row in rows" :key="row.id" :checked="row.included" :title="row.address"
            @change="check(row,!!$event)">{{row.name}}</TCheckbox>
        </div>
      </div>

      <t-table size="small" row-key="id" :columns="columns" :data="currentRows" :hover="false" table-layout="fixed"
        class="receipt-table">
        <template #empty><t-empty description="请选择本次入库的存储地点"/></template>
        <template #location="{row}">
          <div class="site-info" :data-site-id="row.id" :data-location="row.name">
            <TCheckbox v-if="direct||lines" :checked="row.included" :aria-label="row.name" @change="check(row,!!$event)"/>
            <div>
              <div class="site-name">{{row.name}}<small v-if="row.added">新增</small>
                <t-link v-if="row.added" data-remove-site theme="default" :aria-label="'移除'+row.name"
                  href="#" @click.prevent="discard(row)"><MinusCircleIcon/></t-link>
              </div>
              <div class="address"><LocationIcon/>{{row.address}}</div>
              <div v-if="small" class="mini-stock">库存 {{row.total}}<template v-if="subtotal(row)&&!overflow"> → {{row.total+subtotal(row)}}</template></div>
              <div v-if="small && (direct||lines||modes) && row.unpaid.selected" class="compact-provider">
                <span class="mini-stock">供货方</span>
                <OrganisationSelect title="供货方" data-provider v-model="row.provider"/>
                <div v-if="attempted&&!lookup(row.provider)" role="alert" class="list-error">请选择供货方</div>
              </div>
              <div v-if="inputError(row)" class="list-error" role="alert">请填写本地点的入库数量</div>
            </div>
          </div>
        </template>

        <template #paid="{row}"><Quantity :row="row" field="paid" :attempted="attempted"/></template>
        <template #unpaid="{row}"><Quantity :row="row" field="unpaid" :attempted="attempted"/></template>

        <template #line="{row}">
          <div v-if="states(row).length===2" class="line-stack">
            <div v-for="key of kinds" :key="key">
              <PurchaseStatus :type="status(key)"/>
              <t-link theme="default" href="#" :aria-label="'移除'+label(key)" @click.prevent="drop(row,key)"><CloseIcon/></t-link>
            </div>
          </div>
          <div v-else class="line-state">
            <t-select :value="states(row)[0]" placeholder="请选择" aria-label="购买状态" @change="choose(row,$event)">
              <t-option v-for="key of kinds" :key="key" :label="label(key)" :value="key"><PurchaseStatus :type="status(key)"/></t-option>
            </t-select>
            <t-link v-if="selected(row)" theme="primary" href="#" class="add-line" :title="'增加'+label(other(states(row)[0]))" :aria-label="'增加'+label(other(states(row)[0]))"
              @click.prevent="choose(row,'both')"><AddIcon/></t-link>
          </div>
        </template>
        <template #lineQty="{row}">
          <div v-if="selected(row)" class="line-stack">
            <Quantity v-for="key of states(row)" :key="key" :row="row" :field="key" :attempted="attempted" fixed/>
          </div>
          <t-input v-else disabled placeholder="请输入数量"/>
        </template>

        <template #mode="{row}">
          <t-select v-if="small" :value="mode(row)" placeholder="请选择" clearable
            :options="[{label:'已购买',value:'paid'},{label:'未购买',value:'unpaid'},{label:'两种都有',value:'both'}]"
            @change="$event?choose(row,$event):clearRow(row)"/>
          <div v-else class="mode-picker">
          <t-radio-group :value="mode(row)" variant="default-filled" aria-label="购买状态" @change="choose(row,$event)">
            <t-radio-button value="paid">已购买</t-radio-button>
            <t-radio-button value="unpaid">未购买</t-radio-button>
            <t-radio-button value="both">两种都有</t-radio-button>
          </t-radio-group>
          <t-link v-if="selected(row)" class="clear-mode" href="#" theme="default" title="清空此行" :aria-label="'清空'+row.name" @click.prevent="clearRow(row)"><CloseIcon/></t-link>
          </div>
        </template>
        <template #modeQty="{row}">
          <div v-if="selected(row)" class="line-stack">
            <div v-for="key of states(row)" :key="key" class="mode-line">
              <PurchaseStatus v-if="mode(row)==='both'" :type="status(key)"/>
              <Quantity :row="row" :field="key" :attempted="attempted" placeholder="入库数量" fixed/>
            </div>
          </div>
          <span v-else class="quiet">—</span>
        </template>

        <template #supplier="{row}">
          <div v-if="row.unpaid.selected" class="supplier-field" :class="{second:mode(row)==='both' && !direct}">
            <OrganisationSelect title="供货方" data-provider v-model="row.provider" :status="attempted&&!lookup(row.provider)?'error':undefined"/>
            <div v-if="attempted&&!lookup(row.provider)" role="alert" class="list-error">请选择供货方</div>
          </div>
          <span v-else class="quiet">—</span>
        </template>
        <template #pair="{row}">
          <Amounts :row="row" :attempted="attempted"/>
        </template>
        <template #amounts="{row}">
          <div v-if="selected(row)" class="status-quantities">
            <div v-for="key of states(row)" :key="key">
              <PurchaseStatus :type="status(key)"/><b>{{amount(row[key])}}</b>
              <small v-if="key==='unpaid'">{{lookup(row.provider)?.name||'待选供货方'}}</small>
            </div>
          </div>
          <span v-else class="quiet">—</span>
        </template>
        <template #adjust="{row}">
          <t-popup trigger="click" placement="left" :visible="editing===row.id" :destroy-on-close="true"
            @visible-change="open=>{if(open) editing=row.id;else if(editing===row.id) editing=undefined}">
            <t-link href="#" theme="primary" :data-adjust="row.name" @click.prevent>{{selected(row)?'修改':'填写'}}</t-link>
            <template #content>
              <section class="float-amounts">
                <strong>{{row.name}}</strong>
                <Amounts :row="row" :attempted="attempted" expanded/>
                <div class="float-actions">
                  <t-link href="#" @click.prevent="clearRow(row)">清空</t-link>
                  <t-button theme="primary" @click="finishEdit(row)">完成</t-button>
                </div>
              </section>
            </template>
          </t-popup>
        </template>
        <template #stock="{row}">
          <span class="stock-pair">{{row.total}}<template v-if="subtotal(row)&&!overflow"><ArrowRightIcon/><b>{{row.total+subtotal(row)}}</b></template></span>
        </template>
        <template #after="{row}">
          <b v-if="subtotal(row)&&!overflow" data-site-after>{{row.total+subtotal(row)}}</b><span v-else class="quiet">—</span>
        </template>
      </t-table>

      <div class="receipt-foot">
        <t-link v-if="!selectFirst" theme="primary" data-add-site href="#" @click.prevent="startAdd"><AddIcon/>新增地点</t-link>
        <span v-if="!chosen.length && attempted" class="list-error" role="alert">请至少选择一处入库地点</span>
        <span v-else-if="overflow" class="list-error" role="alert">数量过大，请核对后再填写</span>
        <div class="receipt-summary" data-summary aria-live="polite">
          <span>已选 {{chosen.length}} 处</span>
          <span>已购买 <b>{{paid}}</b></span><span>未购买 <b>{{unpaid}}</b></span>
          <span>合计入库 <strong>{{sum}}</strong> {{product.unit}}</span>
        </div>
      </div>
      <div v-if="hasUnpaid" class="list-notice">
        <ErrorTriangleFilledIcon/>请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。
      </div>
      <t-form-item label="备注" name="note" class="list-note">
        <TTextarea v-model="draft.note" :maxlength="200" :autosize="{minRows:1,maxRows:4}" placeholder="请输入备注"/>
      </t-form-item>
    </section>
  </AdminFormDialog>
</template>
