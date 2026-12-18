<script setup lang="ts">
import {computed,nextTick,onUnmounted,ref} from 'vue';
import {AddIcon, ChevronDownIcon} from 'tdesign-icons-vue-next';
import {MessagePlugin, type UploadFile} from 'tdesign-vue-next';
import AdminFormDialog from '@/components/foundation/official/AdminFormDialog.vue';
import DecimalInput from '@/components/DecimalInput.vue';
import {operationConfirmation} from '@/components/foundation/actions/confirmation';
import {fieldFeedback,requiredFieldFeedback} from '@/utils/formValidation';
import {rejectFormSubmission} from '@/utils/submitValidation';
import type {StorePaymentNameOption} from '@/services/storePaymentNames';
import {channels,money,type Order} from './data';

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
  list.value?.lastElementChild?.scrollIntoView({block:'nearest'});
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
    width="min(1140px, 96vw)" form-layout="custom" confirm-function="save" :confirmation="operationConfirmation('登记收款')"
    :close-on-overlay-click="false" destroy-on-close @confirm="submit">
    <div class="receipt-body">
      <aside class="order-check" aria-label="核对订单">
        <div class="receipt-id"><strong>{{order.number}}</strong><t-tag variant="light" theme="primary">已确认</t-tag></div>
        <dl class="order-data">
          <dt>客户</dt><dd><strong>{{order.customerName}}</strong>　{{order.phone}}</dd>
          <dt>收货地址</dt><dd>{{order.address}}</dd>
          <dt>负责人</dt><dd>{{order.ownerName}}</dd>
          <dt>下单时间</dt><dd>{{order.createdAt.replace('T',' ').slice(0,16)}}</dd>
          <dt>商品</dt><dd class="product-count">{{order.lines.length}} 款，共 {{order.quantity}} 件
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
        <div ref="list" class="entries">
          <section v-for="(row,i) in form.items" :key="row.key" class="entry" :aria-label="'第 '+(i+1)+' 笔'">
            <header><b>第 {{i+1}} 笔</b>
              <t-link v-if="form.items.length>1" theme="danger" @click="form.items.splice(i,1)">移除</t-link>
            </header>
            <div class="entry-fields form-grid">
              <t-form-item label="收款渠道" required-mark v-bind="requiredFieldFeedback(row.method,'收款渠道',attempted,true)">
                <t-radio-group v-model="row.method" variant="primary-filled">
                  <t-radio-button v-for="name in channels" :key="name" :value="name">{{name}}</t-radio-button>
                </t-radio-group>
              </t-form-item>
              <t-form-item label="金额" required-mark class="entry-amount" v-bind="fieldFeedback(amountError(row),amountError(row))">
                <DecimalInput v-model="row.amount" :decimal-places="2" plain placeholder="请输入金额" suffix="元"
                  @update:model-value="edited=row.key"/>
              </t-form-item>
              <t-form-item label="款项名称" required-mark class="entry-name" v-bind="fieldFeedback(nameError(row),nameError(row))">
                <t-radio-group v-if="compactNames" v-model="row.nature" variant="primary-filled">
                  <t-radio-button v-for="o in names" :key="o.id" :value="o.id" :disabled="occupied(o.id,row.key)">{{o.name}}</t-radio-button>
                </t-radio-group>
                <t-select v-else v-model="row.nature" placeholder="请选择款项名称" filterable
                  :options="names.map(o=>({value:o.id,label:o.name,disabled:occupied(o.id,row.key)}))"/>
              </t-form-item>
              <t-form-item label="实际时间" required-mark v-bind="requiredFieldFeedback(row.at,'实际时间',attempted,true)">
                <t-date-picker v-model="row.at" enable-time-picker allow-input format="YYYY-MM-DD HH:mm" value-type="YYYY-MM-DD HH:mm"
                  :time-picker-props="{format:'HH:mm'}" placeholder="请选择实际时间"/>
              </t-form-item>
            </div>
          </section>
        </div>
        <div class="add-entry"><t-button theme="primary" variant="outline" :disabled="atLimit" @click="add">
          <template #icon><AddIcon/></template>增加款项
        </t-button><span>本店可选 {{names.length}} 个款项，每项限选一次</span></div>
        <t-form-item label="收款凭证">
          <div class="receipt-images">
          <t-upload v-model:files="form.proof" theme="image" accept="image/*" :max="5" multiple
            :request-method="localOnly" :use-mock-progress="false" :show-image-file-name="false"
            :locale="{triggerUploadText:{image:'上传凭证'}}" :input-attributes="{'aria-label':'上传凭证'}"
            :before-upload="file=>!!file.raw?.type.startsWith('image/')" allow-upload-duplicate-file />
          <div class="receipt-help">最多上传 5 张图片，已选 {{form.proof.length}} 张</div>
          </div>
        </t-form-item>
        <t-form-item label="备注">
          <t-textarea v-model="form.remark" placeholder="请输入备注" :maxlength="200" :autosize="{minRows:2,maxRows:4}" show-limit-number/>
        </t-form-item>
      </section>
    </div>
  </AdminFormDialog>
</template>
<style scoped>
.receipt-body {display:grid;grid-template-columns:320px minmax(0,1fr);gap:28px;color:var(--td-text-color-primary);font:var(--td-font-body-medium);font-variant-numeric:tabular-nums}
.order-check,.receipt-editor {min-width:0;max-height:calc(100vh - 202px);overflow:auto;overscroll-behavior:contain}
.order-check {background:var(--td-bg-color-secondarycontainer);border-radius:var(--td-radius-medium);padding:20px;display:flex;flex-direction:column;gap:22px}
.receipt-id,.product-count,.entry header,.batch-total>div,.goods-popup>div {display:flex;align-items:center;justify-content:space-between;gap:8px}
.receipt-id strong {font:var(--td-font-title-large);font-weight:600}
.order-check dl {display:grid;grid-template-columns:70px 1fr;gap:14px 10px}
.order-check dt,.batch-total,.receipt-help,.goods-popup small {color:var(--td-text-color-secondary)}
.order-check dd {min-width:0}
.order-check .order-sums {grid-template-columns:auto 1fr;border-top:1px solid var(--td-component-stroke);padding-top:20px}
.order-sums dd {text-align:right;font-weight:500}
.batch-total {margin-top:auto;border-top:1px solid var(--td-component-stroke);padding-top:16px;display:grid;gap:10px}
.batch-total strong {font:var(--td-font-headline-small);font-size:24px;line-height:32px;font-weight:600;color:var(--td-brand-color)}
.batch-total .error {color:var(--td-error-color)}
.goods-popup {width:330px;max-height:min(300px,40vh);overflow:auto;overscroll-behavior:contain;padding-inline:10px}
.goods-popup>div {padding:10px 0;color:var(--td-text-color-primary)}
.goods-popup>div+div {border-top:1px solid var(--td-component-stroke)}
.goods-popup small {display:block;font:var(--td-font-body-small)}
.goods-popup span {white-space:nowrap}
.receipt-editor {padding:1px 6px 1px 0}
.entry header {margin-bottom:14px}
.entry header b {font:var(--td-font-title-medium);font-weight:600}
.entry+.entry {border-top:1px solid var(--td-component-stroke);margin-top:20px;padding-top:16px}
.entry-fields {display:grid;grid-template-columns:minmax(388px,1.2fr) minmax(0,1fr);column-gap:14px}
.add-entry {display:flex;align-items:center;gap:16px;color:var(--td-text-color-secondary);padding-block:20px;border-bottom:1px solid var(--td-component-stroke);margin-bottom:20px}
.receipt-images {width:100%;min-width:0}
.receipt-help {width:100%;font:var(--td-font-body-small);margin-top:6px}
@media(max-height:820px){
  .order-check {gap:14px;padding:16px}
  .order-check dl {row-gap:10px}
  .order-check .order-sums,.batch-total {padding-top:12px}
}
@media(max-width:1140px){
  .receipt-body {grid-template-columns:282px minmax(0,1fr);gap:16px}
  .order-check {padding:14px}
  .entry-fields {grid-template-columns:1fr}
}
</style>
