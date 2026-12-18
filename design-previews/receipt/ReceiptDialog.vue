<script setup lang="ts">
import {computed,nextTick,onUnmounted,ref} from 'vue';
import {AddIcon, ChevronDownIcon, CloseIcon} from 'tdesign-icons-vue-next';
import {MessagePlugin, type UploadFile} from 'tdesign-vue-next';
import AdminFormDialog from '@/components/foundation/official/AdminFormDialog.vue';
import DecimalInput from '@/components/DecimalInput.vue';
import {operationConfirmation} from '@/components/foundation/actions/confirmation';
import {fieldFeedback,requiredFieldFeedback} from '@/utils/formValidation';
import {rejectFormSubmission} from '@/utils/submitValidation';
import type {StorePaymentNameOption} from '@/services/storePaymentNames';
import {channels,money,options,type Order} from './data';

const props=defineProps<{order:Order, demo:boolean, names:StorePaymentNameOption[]}>();
const visible=defineModel<boolean>('visible',{required:true});
const dialog=ref<InstanceType<typeof AdminFormDialog>>();
const list=ref<HTMLElement>();
let key=0;
function entry(amount='',method='',nature=''){
  const now=new Date();
  const pad=(value:number)=>String(value).padStart(2,'0');
  const at=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+' '+pad(now.getHours())+':'+pad(now.getMinutes());
  return {key:++key,amount,method,nature,at};
}
const form=ref({
  items:props.demo && props.names.length>=2?[entry('3000.00','微信',props.names[0].id),entry('2000.00','银行转账',props.names[1].id)]:[entry()],
  proof:[] as UploadFile[],remark:'',
});
const fields=['收款渠道','款项名称','金额','实际时间'];
const wide=computed(()=>form.value.items.length>=4);
const edited=ref<number>();
const attempted=ref(false);
const cents=(amount:number|string)=>Math.round(Number(amount||0)*100);
const collected=computed(()=>form.value.items.reduce((sum,row)=>sum+cents(row.amount),0));
const balance=computed(()=>cents(props.order.total)-cents(props.order.received)-collected.value);
const overflowKey=computed(()=>{
  if(balance.value>=0) return;
  const rows=form.value.items;
  return (rows.find(row=>row.key===edited.value && cents(row.amount)>0)
    ?? rows.slice().reverse().find(row=>cents(row.amount)>0))?.key;
});
function amountError(row:ReturnType<typeof entry>){
  if(!(cents(row.amount)>0)) return attempted.value?'请输入大于 0 的金额':'';
  if(row.key===overflowKey.value) return '累计超收 '+money(-balance.value/100)+'，请调低金额';
  return '';
}
const atLimit=computed(()=>form.value.items.length>=props.names.length);
const occupied=(id:string,key:number)=>form.value.items.some(row=>row.key!==key && row.nature===id);
const compactNames=computed(()=>props.names.length<=4 && props.names.every(o=>o.name.length<=3));
function nameError(row:ReturnType<typeof entry>){
  if(!props.names.length) return '暂无可用款项名称，请先配置';
  if(row.nature && occupied(row.nature,row.key)) return '本次收款已选择该款项，请换一个款项';
  if(row.nature && !props.names.some(o=>o.id===row.nature)) return '请重新选择可用款项';
  return attempted.value && !row.nature?'请选择款项名称':'';
}
async function add(){
  if(atLimit.value) return;
  form.value.items.push(entry());
  await nextTick();
  list.value?.lastElementChild?.scrollIntoView({block:'nearest',inline:'nearest'});
}
const urls:string[]=[];
async function localOnly(file:UploadFile|UploadFile[]){
  const image=Array.isArray(file)?file[0]:file;
  if(!image.raw?.type.startsWith('image/')) return {status:'fail' as const,error:'请选择图片'};
  const url=URL.createObjectURL(image.raw);
  urls.push(url);
  return {status:'success' as const,response:{url}};
}
onUnmounted(()=>urls.forEach(url=>URL.revokeObjectURL(url)));
function submit(){
  attempted.value=true;
  const items=form.value.items;
  if(balance.value<0 || items.length>props.names.length || items.some(row=>!row.method || nameError(row) || !row.at || amountError(row))){
    return rejectFormSubmission(dialog.value);
  }
  visible.value=false;
  MessagePlugin.success('模拟登记成功 · '+props.order.number+' · '+items.length+' 笔，合计 '+money(collected.value/100)+'（未入账）');
}
</script>
<template>
  <AdminFormDialog ref="dialog" v-model:visible="visible" header="登记收款" :data="form"
    :width="wide ? 'min(1340px, 96vw)' : 'min(1140px, 96vw)'" form-layout="custom"
    confirm-function="save" :confirmation="operationConfirmation('登记收款')"
    :close-on-overlay-click="false" destroy-on-close @confirm="submit">
    <div class="receipt-body">
      <aside class="order-check" aria-label="核对订单">
        <div class="receipt-id">
          <strong>{{order.number}}</strong><t-tag variant="light" theme="primary">已确认</t-tag>
        </div>
        <dl class="order-data">
          <dt>客户</dt><dd class="order-contact"><b>{{order.customerName}}</b>{{order.phone}}</dd>
          <dt>收货地址</dt><dd>{{order.address}}</dd>
          <dt>负责人</dt><dd>{{order.ownerName}}</dd>
          <dt>下单时间</dt><dd>{{order.createdAt.replace('T',' ').slice(0,16)}}</dd>
          <dt>商品</dt><dd class="product-count">{{order.lines.length}} 款 · {{order.quantity}} 件
            <t-popup trigger="click" placement="right" :show-arrow="true">
              <t-link theme="primary">查看明细<ChevronDownIcon/></t-link>
              <template #content>
                <div class="goods-popup" tabindex="0">
                  <div v-for="line in order.lines" :key="line.id">
                    <div>{{line.name}}<small>{{line.specification}}</small></div><span>× {{line.quantity}}</span>
                  </div>
                </div>
              </template>
            </t-popup>
          </dd>
        </dl>
        <dl class="order-sums">
          <dt>订单总金额</dt><dd>{{money(order.total)}}</dd>
          <dt>已收金额</dt><dd>{{money(order.received)}}</dd>
          <dt>待收金额</dt><dd>{{money(order.outstanding)}}</dd>
        </dl>
        <div class="batch-total" aria-live="polite">
          <div>本次收款（{{form.items.length}} 笔）<strong>{{money(collected/100)}}</strong></div>
          <div v-if="balance>=0">收款后待收<span>{{money(balance/100)}}</span></div>
          <div v-else class="error">超出订单总金额<span>{{money(-balance/100)}}</span></div>
        </div>
      </aside>
      <section class="receipt-editor zdm-admin-single-form" aria-label="收款信息">
        <div class="entry-bar">
          <div><strong>收款明细</strong><span>{{form.items.length}} / {{names.length}} 笔 · 每个款项限选一次</span></div>
          <t-button theme="primary" variant="outline" :disabled="atLimit" @click="add">
            <template #icon><AddIcon/></template>增加款项
          </t-button>
        </div>
        <div class="matrix" :class="{single:form.items.length===1}">
          <div class="entry-labels" aria-hidden="true">
            <span></span><span v-for="field in fields" :key="field">{{field}}</span>
          </div>
          <div ref="list" class="entries">
            <section v-for="(row,i) in form.items" :key="row.key" class="entry form-grid" :aria-label="'第 '+(i+1)+' 笔'">
              <header>
                <b>第 {{i+1}} 笔</b>
                <t-tooltip v-if="form.items.length>1" :content="'移除第 '+(i+1)+' 笔'">
                  <t-button theme="default" variant="text" size="small" :aria-label="'移除第 '+(i+1)+' 笔'" @click="form.items.splice(i,1)">
                    <template #icon><CloseIcon/></template>
                  </t-button>
                </t-tooltip>
              </header>
              <t-form-item label-width="0" v-bind="requiredFieldFeedback(row.method,'收款渠道',attempted,true)">
                <t-radio-group v-if="form.items.length===1" v-model="row.method" aria-label="收款渠道" variant="outline">
                  <t-radio-button v-for="name in channels" :key="name" :value="name">{{name}}</t-radio-button>
                </t-radio-group>
                <t-select v-else v-model="row.method" :options="options(channels)" placeholder="请选择收款渠道"
                  :input-props="{'aria-label':'收款渠道'}"/>
              </t-form-item>
              <t-form-item label-width="0" class="entry-name" v-bind="fieldFeedback(nameError(row),nameError(row))">
                <t-radio-group v-if="compactNames && form.items.length===1" v-model="row.nature" aria-label="款项名称" variant="outline">
                  <t-radio-button v-for="o in names" :key="o.id" :value="o.id">{{o.name}}</t-radio-button>
                </t-radio-group>
                <t-select v-else v-model="row.nature" placeholder="请选择款项名称" :filterable="names.length>6"
                  :input-props="{'aria-label':'款项名称'}"
                  :options="names.map(o=>({value:o.id,label:o.name,disabled:occupied(o.id,row.key)}))"/>
              </t-form-item>
              <t-form-item label-width="0" class="entry-amount" v-bind="fieldFeedback(amountError(row),amountError(row))">
                <DecimalInput v-model="row.amount" :decimal-places="2" plain placeholder="请输入金额" aria-label="金额" suffix="元"
                  @update:model-value="edited=row.key"/>
              </t-form-item>
              <t-form-item label-width="0" v-bind="requiredFieldFeedback(row.at,'实际时间',attempted,true)">
                <t-date-picker v-model="row.at" enable-time-picker allow-input format="YYYY-MM-DD HH:mm" value-type="YYYY-MM-DD HH:mm"
                  :input-props="{'aria-label':'实际时间'}" :time-picker-props="{format:'HH:mm'}" placeholder="请选择实际时间"/>
              </t-form-item>
            </section>
          </div>
        </div>
        <div class="extras">
          <div class="extra-label">收款凭证</div>
          <div class="receipt-images">
            <t-upload v-model:files="form.proof" theme="image" accept="image/*" :max="5" multiple
              :request-method="localOnly" :use-mock-progress="false" :show-image-file-name="false"
              :locale="{triggerUploadText:{image:'上传凭证'}}" :input-attributes="{'aria-label':'上传凭证'}"
              :before-upload="file=>!!file.raw?.type.startsWith('image/')" allow-upload-duplicate-file />
            <span class="receipt-help">已选 {{form.proof.length}} 张，最多上传 5 张图片</span>
          </div>
          <div class="extra-label">备注</div>
          <t-textarea v-model="form.remark" aria-label="备注" placeholder="请输入备注" :maxlength="200" :autosize="{minRows:2,maxRows:4}" show-limit-number/>
        </div>
      </section>
    </div>
  </AdminFormDialog>
</template>
<style scoped>
.receipt-body {
  display:grid; grid-template-columns:318px minmax(0,1fr); gap:32px;
  color:var(--td-text-color-primary); font:var(--td-font-body-medium);font-variant-numeric:tabular-nums;
  /* Native Dialog retains 48px above and below in addition to its header, footer and padding. */
  max-height:calc(100dvh - 274px);grid-template-rows:minmax(0,auto);
}
.order-check,.receipt-editor {min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain}
.order-check {padding-right:28px;border-right:1px solid var(--td-component-stroke);display:flex;flex-direction:column;gap:20px}
.receipt-id,.product-count,.entry header,.batch-total>div,.goods-popup>div,.entry-bar {
  display:flex;align-items:center;justify-content:space-between;gap:8px
}
.receipt-id,.entry-bar {min-height:32px}
.receipt-id strong,.entry-bar strong {font:var(--td-font-title-large);font-weight:600}
.order-check dl {display:grid;grid-template-columns:68px 1fr;gap:12px}
.order-check dt,.batch-total,.receipt-help,.goods-popup small,.entry-bar span {color:var(--td-text-color-secondary)}
.order-check dd {min-width:0}
.order-contact {display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.order-contact b {font-size:16px;font-weight:600}
.order-check .order-sums {grid-template-columns:auto 1fr;border-top:1px solid var(--td-component-stroke);padding-top:20px}
.order-sums dd {text-align:right;font-weight:500}
.order-sums :last-child {font-weight:600}
.batch-total {
  margin-top:auto;padding:16px;display:grid;gap:10px;
  background:var(--td-brand-color-light);border-radius:var(--td-radius-medium)
}
.batch-total>div:first-child {color:var(--td-text-color-primary);font-weight:500;flex-wrap:wrap}
.batch-total strong {font:var(--td-font-title-large);font-size:22px;line-height:30px;font-weight:600;color:var(--td-brand-color)}
.batch-total .error {color:var(--td-error-color)}
.goods-popup {width:330px;max-height:min(300px,40vh);overflow:auto;overscroll-behavior:contain;padding-inline:10px}
.goods-popup>div {padding:10px 0;color:var(--td-text-color-primary)}
.goods-popup>div+div {border-top:1px solid var(--td-component-stroke)}
.goods-popup small {display:block;font:var(--td-font-body-small)}
.goods-popup span {white-space:nowrap}
.receipt-editor {padding:0 4px 0 0}
.entry-bar>div {display:flex;align-items:baseline;gap:12px}
.entry-bar span {font:var(--td-font-body-small)}
.matrix,.extras {display:grid;grid-template-columns:94px minmax(0,1fr)}
.matrix {margin:16px 0 24px;grid-template-rows:auto repeat(4,minmax(32px,auto));row-gap:16px}
/* Leave room for the common form feedback line, including compact viewports. */
.matrix:has(.entry .t-is-error) {row-gap:26px}
.entry-labels,.entries,.entry.form-grid {display:grid;grid-row:1/-1;grid-template-rows:subgrid;row-gap:inherit}
.entry-labels span {line-height:32px}
.entry-labels span:not(:first-child)::before {content:'*';color:var(--td-error-color);margin-right:4px}
.entry-labels span:first-child,.entry header {background:var(--td-bg-color-secondarycontainer);height:34px}
.entry-labels span:first-child {border-radius:var(--td-radius-medium) 0 0 var(--td-radius-medium)}
.entries {grid-auto-flow:column;grid-auto-columns:minmax(176px,1fr);column-gap:0;overflow-x:auto;min-width:0}
.entry.form-grid {min-width:0;grid-template-columns:minmax(0,1fr);padding-inline:8px}
.entry:first-child {padding-left:0}
.entry:last-child {padding-right:0}
.entry header {margin:0 -8px;padding:0 8px}
.entry:first-child header {margin-left:0;padding-left:0}
.entry:last-child header {margin-right:0;border-radius:0 var(--td-radius-medium) var(--td-radius-medium) 0}
.entry header b {font-weight:500}
.single {margin-top:24px;grid-template-rows:0 repeat(4,minmax(32px,auto))}
.single .entry header,.single .entry-labels span:first-child {visibility:hidden;height:0}
.extras {border-top:1px solid var(--td-component-stroke);padding-top:20px;row-gap:18px}
.extra-label {line-height:32px;padding-left:10px}
.receipt-images {min-width:0;display:flex;align-items:center;flex-wrap:wrap;gap:8px 18px}
.receipt-help {font:var(--td-font-body-small)}
@media(max-height:800px){
  .order-check {gap:14px}
  .order-check dl {row-gap:9px}
  .order-check .order-sums {padding-top:14px}
  .matrix {row-gap:12px;margin:12px 0 16px}
  .extras {row-gap:12px;padding-top:14px}
}
@media(max-height:710px){
  .order-check {gap:8px}
  .order-check dl {row-gap:5px}
  .order-check .order-sums {padding-top:8px}
  .batch-total {padding:8px 12px;gap:2px}
  .entry-bar {position:sticky;top:0;z-index:2;background:var(--td-bg-color-container)}
}
@media(max-width:1120px){
  .receipt-body {grid-template-columns:280px minmax(0,1fr);gap:18px}
  .order-check {padding-right:16px}
}
</style>