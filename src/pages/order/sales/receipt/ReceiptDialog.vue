<script setup lang="ts">
import {computed,nextTick,ref,watch,onBeforeUnmount} from 'vue';
import {AddIcon, ChevronDownIcon, AttachIcon, DeleteIcon} from 'tdesign-icons-vue-next';
import {adminFeedback} from '@/components/foundation';
import {ApiFieldError, OperationBlockedError} from '@/services/http';
import {requireCurrentStoreScope} from '@/services/storeScopeValidity';
import {statuses} from '../../status';
import {type UploadFile} from 'tdesign-vue-next';
import AdminFormDialog from '@/components/foundation/official/AdminFormDialog.vue';
import ProofFiles from './ProofFiles.vue';
import {buttonTheme} from '@/components/foundation/actions/buttonFunctions';
import DecimalInput from '@/components/DecimalInput.vue';
import {operationConfirmation} from '@/components/foundation/actions/confirmation';
import {fieldFeedback,requiredFieldFeedback} from '@/utils/formValidation';
import {rejectFormSubmission} from '@/utils/submitValidation';
import {cents,money} from './money';
import {channels,registerReceipt,type ReceiptSession} from './api';

const props=defineProps<{session:ReceiptSession}>();
const {order,names}=props.session;
const emit=defineEmits<{close:[]; saved:[]}>();
const busy=ref(false);
const submission=crypto.randomUUID();
const controller=new AbortController();
onBeforeUnmount(()=>controller.abort());
const status= statuses.find(item=>item.value===order.status)?.label;
const quantity=order.lines.reduce((sum,line)=>sum+line.quantity,0);
const pane=ref<HTMLElement>();
const list=ref<HTMLElement>();
let key=0;
function entry(){
  const now=new Date();
  const pad=(value:number)=>String(value).padStart(2,'0');
  const at=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+' '+pad(now.getHours())+':'+pad(now.getMinutes());
  return {key:++key,amount:'',method:'',nature:'',at,proof:[] as UploadFile[]};
}
const form=ref({items:[entry()],remark:''});
const serverError=ref<{key:number;field:string;message:string}>();
watch(form,()=>{serverError.value=undefined},{deep:true,flush:'sync'});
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
const pending=cents(order.total)-cents(order.received);
const collected=computed(()=>form.value.items.reduce((sum,row)=>sum+cents(row.amount),0n));
const balance=computed(()=>pending-collected.value);
const overflowKey=computed(()=>{
  if(balance.value>=0) return;
  const rows=form.value.items;
  return (rows.find(row=>row.key===edited.value && cents(row.amount)>0)
    ?? rows.slice().reverse().find(row=>cents(row.amount)>0))?.key;
});
function feedback(row:Entry,field:string){
  const error=serverError.value;
  return error?.key===row.key && error.field===field ? error.message : '';
}
function amountError(row:ReturnType<typeof entry>){
  if(feedback(row,'amount')) return feedback(row,'amount');
  if(!(cents(row.amount)>0)) return attempted.value?'请输入大于 0 的金额':'';
  if(row.key===overflowKey.value) return '累计超收 '+money(-balance.value)+'，请调低金额';
  return '';
}
const atLimit=computed(()=>form.value.items.length>=names.length);
const occupied=(id:string,key:number)=>form.value.items.some(row=>row.key!==key && row.nature===id);
function nameError(row:ReturnType<typeof entry>){
  if(feedback(row,'nature')) return feedback(row,'nature');
  if(!names.length) return '暂无可用款项名称，请先配置';
  if(row.nature && occupied(row.nature,row.key)) return '本次收款已选择该款项，请换一个款项';
  if(row.nature && !names.some(o=>o.id===row.nature)) return '请重新选择可用款项';
  return attempted.value && !row.nature?'请选择款项名称':'';
}
type Entry=ReturnType<typeof entry>;
function moveChannel(event:KeyboardEvent,row:Entry,index:number){
  const step=({ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1} as Partial<Record<string,number>>)[event.key];
  if(!step) return;
  event.preventDefault();
  const next=(index+step+channels.length)%channels.length;
  row.method=channels[next];
  (event.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
}
function description(row:Entry){
  const nature=names.find(o=>o.id===row.nature)?.name;
  return [nature,row.method].filter(Boolean).join(' · ') || '待填写';
}
function invalid(row:Entry){
  return !!(serverError.value?.key===row.key || amountError(row) || nameError(row) || (attempted.value && (!row.method || !row.at)));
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
  form.value.items.splice(index,1);
  choose(form.value.items[Math.min(index,form.value.items.length-1)].key);
}
async function submit(){
  if(busy.value) return;
  attempted.value=true;
  const items=form.value.items;
  const first=items.find(invalid);
  if(first || balance.value<0 || items.length>names.length){
    await choose((first??items[0]).key);
    return rejectFormSubmission(pane.value?.querySelector('[data-current="true"]'));
  }
  busy.value=true;
  try {
    await requireCurrentStoreScope();
    if(controller.signal.aborted) return;
    await registerReceipt(props.session,submission,items,form.value.remark,controller.signal);
    if(controller.signal.aborted) return;
    adminFeedback.success('登记收款成功');
    emit('close');
    emit('saved');
  } catch(error) {
    if(controller.signal.aborted) return;
    if(error instanceof ApiFieldError){
      const match=/^items\[(\d+)\]\.(\w+)$/.exec(error.field);
      const row=match && items[Number(match[1])];
      if(match && row){
        serverError.value={key:row.key,field:match[2],message:error.message};
        await choose(row.key);
        return rejectFormSubmission(pane.value?.querySelector('[data-current="true"]'));
      }
    }
    if(error instanceof OperationBlockedError) adminFeedback.warning(error.message);
    else adminFeedback.actionError({action:'登记收款',error});
  } finally {
    busy.value=false;
  }
}
</script>
<template>
  <AdminFormDialog :visible="true" @update:visible="value=>{if(!value && !busy) emit('close')}"
    :confirm-btn="{loading:busy}" :cancel-btn="{disabled:busy}" :close-btn="!busy" :close-on-esc-keydown="!busy" header="登记收款" :data="form"
    width="min(1220px, 96vw)" form-layout="custom"
    confirm-function="save" :confirmation="operationConfirmation('登记收款')"
    :close-on-overlay-click="!busy" destroy-on-close @confirm="submit">
    <div class="receipt-body" :inert="busy">
      <aside class="order-check" aria-label="核对订单">
        <div class="receipt-id">
          <strong>{{order.number}}</strong><t-tag variant="light" theme="primary">{{status}}</t-tag>
        </div>
        <dl class="order-data">
          <dt>客户</dt><dd class="order-contact"><b>{{order.customerName || '—'}}</b>{{order.phone}}</dd>
          <dt>收货地址</dt><dd>{{order.address || '—'}}</dd>
          <dt>负责人</dt><dd>{{order.ownerName}}</dd>
          <dt>下单时间</dt><dd>{{order.createdAt.replace('T',' ').slice(0,16)}}</dd>
          <dt>商品</dt><dd class="product-count">{{order.lines.length}} 款 · {{quantity}} 件
            <t-popup trigger="click" placement="right" :show-arrow="true">
              <t-link theme="primary" hover="color">查看明细<ChevronDownIcon/></t-link>
              <template #content>
                <div class="goods-popup" tabindex="0">
                  <div v-for="(line,index) in order.lines" :key="index">
                    <div>{{line.name}}<small>{{line.specification}}</small></div><span>× {{line.quantity}}</span>
                  </div>
                </div>
              </template>
            </t-popup>
          </dd>
        </dl>
        <dl class="order-sums">
          <dt>订单总金额</dt><dd>{{money(cents(order.total))}}</dd>
          <dt>已收金额</dt><dd>{{money(cents(order.received))}}</dd>
          <dt>待收金额</dt><dd>{{money(pending>0 ? pending : 0n)}}</dd>
        </dl>
        <div class="batch-total" aria-live="polite">
          <div>本次收款（{{form.items.length}} 笔）<strong>{{money(collected)}}</strong></div>
          <div v-if="balance>=0">收款后待收<span>{{money(balance)}}</span></div>
          <div v-else class="error">超出订单总金额<span>{{money(-balance)}}</span></div>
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
                <b v-if="row.amount">{{money(cents(row.amount))}}</b>
                <span v-else class="pending">待填写</span>
              </span>
              <span class="choice-fields">
                <span :class="{pending:!row.method && !row.nature}" :title="description(row)">{{description(row)}}</span>
                <span v-if="invalid(row)" class="issue">请检查</span>
                <span v-else-if="row.proof.length" class="attached"><AttachIcon/>{{row.proof.length}} 个</span>
              </span>
            </button>
          </nav>
          <div ref="pane" class="receipt-pane">
            <section v-for="(row,i) in form.items" :key="row.key" v-show="selected===row.key"
              class="entry" :aria-label="'第 '+(i+1)+' 笔'" :data-current="selected===row.key">
              <header>
                <b>第 {{i+1}} 笔</b>
                <t-button v-if="form.items.length>1" variant="text" :theme="buttonTheme('remove')" shape="square" size="small"
                  :aria-label="'移除第 '+(i+1)+' 笔'" @click="remove(i)">
                  <template #icon><DeleteIcon size="18px"/></template>
                </t-button>
              </header>
              <t-form-item label="收款渠道" required-mark label-width="96px" v-bind="feedback(row,'method') ? fieldFeedback(true,feedback(row,'method')) : requiredFieldFeedback(row.method,'收款渠道',attempted,true)">
                <div class="channel-tags" role="radiogroup" aria-label="收款渠道">
                  <t-check-tag v-for="(name,index) in channels" :key="name" :value="name" size="large"
                    role="radio" :checked="row.method===name" :aria-checked="row.method===name"
                    :tabindex="(row.method || channels[0])===name ? 0 : -1"
                    :checked-props="{theme:'primary',variant:'light-outline'}"
                    :unchecked-props="{variant:'outline'}"
                    @change="row.method=name" @keydown="moveChannel($event,row,index)">{{name}}</t-check-tag>
                </div>
              </t-form-item>
              <t-form-item label="款项名称" required-mark label-width="96px" class="entry-name" v-bind="fieldFeedback(nameError(row),nameError(row))">
                <!-- A select popup is teleported outside its row. Dispose it on a row switch. -->
                <t-select v-if="selected===row.key" v-model="row.nature" placeholder="请选择款项名称" :filterable="names.length>6"
                  :input-props="{'aria-label':'款项名称'}"
                  :options="names.map(o=>({value:o.id,label:o.name,disabled:occupied(o.id,row.key)}))"/>
              </t-form-item>
              <t-form-item label="金额" required-mark label-width="96px" class="entry-amount" v-bind="fieldFeedback(amountError(row),amountError(row))">
                <DecimalInput v-model="row.amount" :decimal-places="2" large-number plain placeholder="请输入金额" aria-label="金额" suffix="元"
                  @update:model-value="edited=row.key"/>
              </t-form-item>
              <t-form-item label="实际时间" required-mark label-width="96px" v-bind="feedback(row,'at') ? fieldFeedback(true,feedback(row,'at')) : requiredFieldFeedback(row.at,'实际时间',attempted,true)">
                <t-date-picker v-model="row.at" enable-time-picker allow-input format="YYYY-MM-DD HH:mm" value-type="YYYY-MM-DD HH:mm"
                  :input-props="{'aria-label':'实际时间'}" :time-picker-props="{format:'HH:mm'}" placeholder="请选择实际时间"/>
              </t-form-item>
              <t-form-item label="收款凭证" label-width="96px" v-bind="fieldFeedback(feedback(row,'proof'),feedback(row,'proof'))">
                <ProofFiles v-model="row.proof" :number="i+1"/>
              </t-form-item>
            </section>
          </div>
        </div>
        <div class="extras">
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
.order-check dt,.batch-total,.goods-popup small,.entry-bar span {color:var(--td-text-color-secondary)}
.order-check dd {min-width:0;overflow-wrap:anywhere}
.order-contact {display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.order-contact b {font:var(--td-font-title-medium);font-weight:600}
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
.goods-popup {width:330px;max-height:min(300px,40vh);overflow:auto;overscroll-behavior:contain;padding-inline:10px;scrollbar-width:none}
.goods-popup::-webkit-scrollbar {display:none}
.goods-popup>div {padding:10px 0;color:var(--td-text-color-primary)}
.goods-popup>div+div {border-top:1px solid var(--td-component-stroke)}
.goods-popup small {display:block;font:var(--td-font-body-small)}
.goods-popup span {white-space:nowrap}
.receipt-editor {display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:16px;padding-right:2px}
.entry-bar>div {display:flex;align-items:baseline;gap:12px}
.entry-bar span {font:var(--td-font-body-small)}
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
.pending {color:var(--td-text-color-placeholder);font-weight:400}
.channel-tags {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.extras {min-width:0}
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
