<script setup lang="ts">
import {computed,nextTick,onUnmounted,ref,watch} from 'vue';
import {AddIcon, ChevronDownIcon, AttachIcon, DeleteIcon} from 'tdesign-icons-vue-next';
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
const pane=ref<HTMLElement>();
const list=ref<HTMLElement>();
let key=0;
function entry(amount='',method='',nature=''){
  const now=new Date();
  const pad=(value:number)=>String(value).padStart(2,'0');
  const at=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+' '+pad(now.getHours())+':'+pad(now.getMinutes());
  return {key:++key,amount,method,nature,at,proof:[] as UploadFile[]};
}
const sampleAmounts=['3000.00','2000.00','600.00','450.00','350.00','500.00','300.00','200.00','700.00','600.00'];
const sampleChannels=['微信','银行转账','现金','支付宝'];
const count=props.demo?Number(document.body.dataset.count || 2):0;
const form=ref({
  items:count ? props.names.slice(0,count).map((o,i)=>entry(sampleAmounts[i],sampleChannels[i%4],o.id)) : [entry()],
  remark:'',
});
const selected=ref(form.value.items[form.value.items.length-1].key);
// Dialog content may mount after its parent, and its size can change with the viewport.
watch(list,(el,_,cleanup)=>{
  if(!el) return;
  const observer=new ResizeObserver(revealCurrent);
  observer.observe(el);
  cleanup(()=>observer.disconnect());
},{flush:'post'});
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
function nameError(row:ReturnType<typeof entry>){
  if(!props.names.length) return '暂无可用款项名称，请先配置';
  if(row.nature && occupied(row.nature,row.key)) return '本次收款已选择该款项，请换一个款项';
  if(row.nature && !props.names.some(o=>o.id===row.nature)) return '请重新选择可用款项';
  return attempted.value && !row.nature?'请选择款项名称':'';
}
type Entry=ReturnType<typeof entry>;
function description(row:Entry){
  const nature=props.names.find(o=>o.id===row.nature)?.name;
  return [nature,row.method].filter(Boolean).join(' · ') || '待填写';
}
function invalid(row:Entry){
  return !!(amountError(row) || nameError(row) || (attempted.value && (!row.method || !row.at)));
}
async function choose(key:number){
  selected.value=key;
  await nextTick();
  if(pane.value) pane.value.scrollTop=0;
  revealCurrent();
}
function revealCurrent(){
  const container=list.value;
  const active=container?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if(container && active){
    const top=active.offsetTop, bottom=top+active.offsetHeight;
    if(top<container.scrollTop+8) container.scrollTop=Math.max(0,top-8);
    else if(bottom>container.scrollTop+container.clientHeight-8)
      container.scrollTop=bottom-container.clientHeight+8;
  }
}
function add(){
  if(atLimit.value) return;
  const row=entry();
  form.value.items.push(row);
  choose(row.key);
}
function remove(index:number){
  if(form.value.items.length===1) return;
  const [removed]=form.value.items.splice(index,1);
  removed.proof.forEach(file=>{ if(file.url) URL.revokeObjectURL(file.url); });
  choose(form.value.items[Math.min(index,form.value.items.length-1)].key);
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
async function submit(){
  attempted.value=true;
  const items=form.value.items;
  const first=items.find(invalid);
  if(first || balance.value<0 || items.length>props.names.length){
    await choose((first??items[0]).key);
    return rejectFormSubmission(pane.value?.querySelector('[data-current="true"]'));
  }
  visible.value=false;
  MessagePlugin.success('模拟登记成功 · '+props.order.number+' · '+items.length+' 笔，合计 '+money(collected.value/100)+'（未入账）');
}
</script>
<template>
  <AdminFormDialog v-model:visible="visible" header="登记收款" :data="form"
    width="min(1220px, 96vw)" form-layout="custom"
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
        <div class="ledger">
          <nav ref="list" class="entries" aria-label="选择收款笔次">
            <button v-for="(row,i) in form.items" :key="row.key" type="button"
              class="receipt-choice" :aria-pressed="row.key===selected" @click="choose(row.key)">
              <span class="choice-title">
                <span>第 {{i+1}} 笔</span>
                <b>{{row.amount ? money(cents(row.amount)/100) : '待填写'}}</b>
              </span>
              <span class="choice-fields">
                <span :title="description(row)">{{description(row)}}</span>
                <span v-if="invalid(row)" class="issue">请检查</span>
                <span v-else-if="row.proof.length" class="attached"><AttachIcon/>{{row.proof.length}} 张</span>
              </span>
            </button>
          </nav>
          <div ref="pane" class="receipt-pane">
            <section v-for="(row,i) in form.items" :key="row.key" v-show="selected===row.key"
              class="entry" :aria-label="'第 '+(i+1)+' 笔'" :data-current="selected===row.key">
              <header>
                <b>第 {{i+1}} 笔</b>
                <t-link v-if="form.items.length>1" theme="danger" :aria-label="'移除第 '+(i+1)+' 笔'" @click="remove(i)">
                  <template #prefix-icon><DeleteIcon/></template>移除此笔
                </t-link>
              </header>
              <t-form-item label="收款渠道" required-mark label-width="96px" v-bind="requiredFieldFeedback(row.method,'收款渠道',attempted,true)">
                <t-radio-group v-model="row.method" aria-label="收款渠道" variant="outline">
                  <t-radio-button v-for="name in channels" :key="name" :value="name">{{name}}</t-radio-button>
                </t-radio-group>
              </t-form-item>
              <t-form-item label="款项名称" required-mark label-width="96px" class="entry-name" v-bind="fieldFeedback(nameError(row),nameError(row))">
                <t-select v-model="row.nature" placeholder="请选择款项名称" :filterable="names.length>6"
                  :input-props="{'aria-label':'款项名称'}"
                  :options="names.map(o=>({value:o.id,label:o.name,disabled:occupied(o.id,row.key)}))"/>
              </t-form-item>
              <t-form-item label="金额" required-mark label-width="96px" class="entry-amount" v-bind="fieldFeedback(amountError(row),amountError(row))">
                <DecimalInput v-model="row.amount" :decimal-places="2" plain placeholder="请输入金额" aria-label="金额" suffix="元"
                  @update:model-value="edited=row.key"/>
              </t-form-item>
              <t-form-item label="实际时间" required-mark label-width="96px" v-bind="requiredFieldFeedback(row.at,'实际时间',attempted,true)">
                <t-date-picker v-model="row.at" enable-time-picker allow-input format="YYYY-MM-DD HH:mm" value-type="YYYY-MM-DD HH:mm"
                  :input-props="{'aria-label':'实际时间'}" :time-picker-props="{format:'HH:mm'}" placeholder="请选择实际时间"/>
              </t-form-item>
              <t-form-item label="收款凭证" label-width="96px">
                <div class="receipt-images">
                  <t-upload v-model:files="row.proof" theme="image" accept="image/*" :max="5" multiple
                    :request-method="localOnly" :use-mock-progress="false" :show-image-file-name="false"
                    :locale="{triggerUploadText:{image:'上传凭证'}}" :input-attributes="{'aria-label':'第 '+(i+1)+' 笔上传凭证'}"
                    :before-upload="file=>!!file.raw?.type.startsWith('image/')" allow-upload-duplicate-file />
                  <span class="receipt-help">第 {{i+1}} 笔 · 已选 {{row.proof.length}} 张，最多 5 张</span>
                </div>
              </t-form-item>
            </section>
          </div>
        </div>
        <div class="extras">
          <div class="extra-label">备注</div>
          <t-textarea v-model="form.remark" aria-label="备注" placeholder="请输入本次登记的备注" :maxlength="200" :autosize="{minRows:2,maxRows:4}" show-limit-number/>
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
  height:min(580px,calc(100dvh - 274px));grid-template-rows:minmax(0,auto);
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
.receipt-editor {display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:16px;padding-right:2px}
.entry-bar>div {display:flex;align-items:baseline;gap:12px}
.entry-bar span,.receipt-help {font:var(--td-font-body-small)}
.ledger {display:grid;grid-template-columns:232px minmax(0,1fr);min-height:0;overflow:hidden;
  border:1px solid var(--td-component-border);border-radius:var(--td-radius-medium)}
.entries,.receipt-pane {min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain}
.entries {position:relative;background:var(--td-bg-color-secondarycontainer);border-right:1px solid var(--td-component-border);
  padding:10px;display:flex;flex-direction:column;gap:8px}
.receipt-choice {display:grid;gap:6px;flex:none;text-align:left;cursor:pointer;
  font:inherit;color:var(--td-text-color-primary);background:var(--td-bg-color-container);
  border:1px solid var(--td-component-stroke);border-radius:var(--td-radius-medium);padding:12px}
.receipt-choice:hover {border-color:var(--td-brand-color-hover)}
.receipt-choice:focus-visible {outline:2px solid var(--td-brand-color);outline-offset:1px}
.receipt-choice[aria-pressed=true] {background:var(--td-brand-color-light);border-color:var(--td-brand-color);color:var(--td-brand-color)}
.choice-title,.choice-fields,.attached {display:flex;align-items:center;justify-content:space-between;gap:6px}
.choice-title {font-weight:500}
.choice-title b {font:var(--td-font-title-medium);font-weight:600}
.choice-fields {min-width:0;font:var(--td-font-body-small);color:var(--td-text-color-secondary)}
.choice-fields>span:first-child {white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.attached,.issue {white-space:nowrap;flex:none}
.attached {gap:2px}
.issue {color:var(--td-error-color)}
.entry {padding:16px 24px 10px}
.entry header {margin-bottom:16px}
.entry header b {font:var(--td-font-title-medium);font-weight:600}
.receipt-images {display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;min-width:0;width:100%}
.extras {display:grid;grid-template-columns:68px minmax(0,1fr)}
.extra-label {line-height:32px}
@media(max-height:800px){
  .order-check {gap:14px}
  .order-check dl {row-gap:9px}
  .order-check .order-sums {padding-top:14px}
  .receipt-editor {gap:12px}
  .entry {padding-block:10px}
  .entry header {margin-bottom:12px}
}
@media(max-height:710px){
  .order-check {gap:8px}
  .order-check dl {row-gap:5px}
  .order-check .order-sums {padding-top:8px}
  .batch-total {padding:8px 12px;gap:2px}
}
@media(max-width:1190px){
  .receipt-body {grid-template-columns:280px minmax(0,1fr);gap:18px}
  .order-check {padding-right:16px}
  .ledger {grid-template-columns:200px minmax(0,1fr)}
  .entry {padding-inline:14px}
}
@media(max-width:1050px){
  .ledger {grid-template-columns:168px minmax(0,1fr)}
  .receipt-body {grid-template-columns:254px minmax(0,1fr)}
  .choice-title {flex-wrap:wrap}
  .receipt-choice {padding:8px}
}
</style>
