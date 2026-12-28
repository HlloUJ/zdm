<script setup lang="ts">
import { computed, reactive, ref, watch, watchEffect, onBeforeUnmount } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { formConfirmation, operationConfirmation } from '@/components/foundation/actions/confirmation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { count, external, own, positions, preview, save, unheld,
  type Change, type Operation, type Request, type Sku } from './stock'
import type { Position } from './detail'
import { countedQuantity, guardQuantity, positiveQuantity } from './positiveQuantity'
import LocationAddress from './LocationAddress.vue'
import SiteComposition from './SiteComposition.vue'
import Product from './Product.vue'

const props=defineProps<{p:Sku; action:Exclude<Operation,'入库'>; fixedSource?:Position}>()
const emit=defineEmits<{close:[];done:[p:Sku,change:Change]}>()
const conversion=props.action==='购买变更'
const stocktake=props.action==='盘点'
const confirmation=conversion?formConfirmation('edit'):operationConfirmation(props.action)
const label=conversion?'变更数量':stocktake?'实盘数量':'出库数量'
const quantityPattern=stocktake?countedQuantity:positiveQuantity
const limitLabel=conversion?'可变更':'可出库'
const stock=positions(props.p)
const possible=stock.filter(bin=>unheld(bin)>0)
const shortWindow=window.matchMedia('(max-height: 823px)')
const short=ref(shortWindow.matches)
function resize() { short.value=shortWindow.matches }
shortWindow.addEventListener('change',resize)
onBeforeUnmount(()=>shortWindow.removeEventListener('change',resize))
const selectSource=computed(()=>stock.length>4 || short.value)
const choices=stock.map((b,index)=>({
  value:index, disabled:!unheld(b),
  label:[b.warehouse,b.stockType,b.provider,limitLabel+' '+unheld(b)].filter(Boolean).join(' · '),
}))
const fields=reactive({provider:'',quantity:'',note:'',
  index:possible.length===1 ? stock.indexOf(possible[0]) : -1})
// A row points to a stable bin key, independent of the selector's order.
const source=computed(()=>props.fixedSource ? props.p.bins[Number(props.fixedSource.key)] : stock[fields.index])
// TDesign exposes the native field through inputRef. Fallthrough attributes go to its wrapper.
const issueInput=ref<{inputRef:HTMLInputElement}>()
watchEffect(()=>{
  const input=issueInput.value?.inputRef
  if (!input) return
  input.inputMode='numeric'
  input.setAttribute('aria-label',label)
  if (source.value) input.setAttribute('aria-describedby',stocktake?'count-difference':'issue-limit')
  else input.removeAttribute('aria-describedby')
})
const target=computed(()=>source.value?.stockType===own?external:own)
const needsProvider=computed(()=>conversion && source.value && target.value===external)
watch(needsProvider,()=>{fields.provider=''})
const attempted=ref(false)
const error=computed(()=>{
  if(!fields.quantity) return attempted.value?controlPlaceholder(label):''
  const n=Number(fields.quantity)
  const valid=conversion ? /^\d+$/.test(fields.quantity) : quantityPattern.test(fields.quantity)
  const bin=source.value
  if (stocktake) {
    if (!valid || !Number.isSafeInteger(n)) return '请输入非负整数'
    if (bin && n<bin.locked) return '实盘数量不能小于锁定库存'
    if (bin && !Number.isSafeInteger(count(props.p)-bin.quantity+n)) return '实盘数量过大'
    return ''
  }
  if (!conversion && valid && bin && n>unheld(bin)) return '超过可出库数量'
  if(!valid || !Number.isSafeInteger(n) || n<1) return '请输入大于 0 的整数'
  if(conversion && bin && n>unheld(bin)) {
    const held=bin.locked?'已锁定 '+bin.locked+' '+props.p.unit+'，':''
    return held+'本次最多可变更 '+unheld(bin)+' '+props.p.unit+'，请减少数量'
  }
  return ''
})
const countFeedback=computed(()=>{
  const bin=source.value
  if (!bin || error.value) return {text:''}
  if (!fields.quantity) return {text:bin.locked?'含锁定库存':''}
  const difference=Number(fields.quantity)-bin.quantity
  if (difference>0) return {text:'盘盈 '+difference,tone:'count-gain'}
  if (difference<0) return {text:'盘亏 '+(-difference),tone:'count-loss'}
  return {text:'账实相符'}
})
const request=computed<Request|null>(()=>{
  if(!source.value || error.value || !fields.quantity || (needsProvider.value&&!fields.provider)) return null
  return {action:props.action,source:source.value,amount:Number(fields.quantity),toProvider:fields.provider}
})
const conversionPreview=computed(()=>conversion && request.value ? preview(props.p,request.value) : null)
let saved=false
function confirm(){
  attempted.value=true
  if(saved || !request.value) return
  const change=save(props.p,request.value,fields.note)
  if(!change) return
  saved=true
  emit('done',props.p,change)
}
</script>

<template>
  <AdminFormDialog :visible="true" :header="action" :data="fields" :confirm-function="conversion?'save':'submit'"
    :confirmation="confirmation" :confirm-btn="{disabled:!!error && !!fields.quantity}"
    width="min(658px,94vw)" :label-width="96"
    :dialog-style="{maxHeight:conversion?'calc(100vh - 96px)':'calc(100vh - 48px)',display:'flex',flexDirection:'column'}"
    close-on-overlay-click dialog-class-name="stock-dialog stock-operation" @confirm="confirm" @close="emit('close')">
    <div class="form-product" :class="{'issue-product':!conversion}"><Product :p="p" details/></div>
    <template v-if="fixedSource">
      <t-form-item label="存储地点">
        <LocationAddress :position="fixedSource" for-issue/>
      </t-form-item>
      <t-form-item :label="conversion?'当前库存':stocktake?'账面库存':'出库库存'">
        <div class="issue-balance" :data-issue-source="action==='出库'?'':undefined"
          :data-stocktake-source="stocktake?'':undefined" :data-conversion-source="conversion?'':undefined">
          <SiteComposition :position="fixedSource"/>
          <div class="issue-counts">
            <span><span class="detail-secondary">总库存</span> {{fixedSource.total}}</span>
            <span><span class="detail-secondary">锁定库存</span> {{fixedSource.locked}}</span>
            <span><span class="detail-secondary">可售库存</span> {{fixedSource.available}}</span>
          </div>
        </div>
      </t-form-item>
    </template>
    <t-form-item v-else-if="selectSource" label="选择库存" name="index" required-mark
      :status="attempted&&!source?'error':undefined"
      :tips="source?'总库存 '+source.quantity+'，已锁定 '+source.locked+'，'+limitLabel+' '+unheld(source):attempted?'请选择库存':''">
      <t-select class="select-source" :value="fields.index>=0?fields.index:undefined" :options="choices"
        placeholder="请选择存放位置和库存类型" @change="fields.index=Number($event)"/>
    </t-form-item>
    <div v-else class="choose-source">
      <div class="source-grid source-titles">
        <span>存放位置</span><span>库存类型</span><span>总库存</span><span>已锁定</span><span>{{limitLabel}}</span>
      </div>
      <t-radio-group v-model="fields.index" aria-label="选择库存" class="source-group">
        <div v-for="(b,i) in stock" :key="i" class="source-choice"
          :class="{selected:i===fields.index,unavailable:!unheld(b)}" @click="unheld(b) && (fields.index=i)">
          <t-radio :value="i" :disabled="!unheld(b)"
            :aria-label="[b.warehouse,b.stockType,b.provider,limitLabel,unheld(b)].join(' ')"/>
          <div class="source-grid">
            <span>{{b.warehouse}}</span>
            <span>{{b.stockType}}<small v-if="b.provider">{{b.provider}}</small></span>
            <span>{{b.quantity}}</span><span>{{b.locked}}</span>
            <span :class="{'zero-qty':!unheld(b)}">{{unheld(b)}}</span>
          </div>
        </div>
      </t-radio-group>
      <div role="alert" class="source-invalid" v-if="attempted&&!source">请选择需要{{conversion?'变更类型':'出库'}}的库存</div>
    </div>
    <t-form-item v-if="conversion&&!needsProvider" label="变更为">
      <t-space v-if="source" align="center"><strong data-target>{{target}}</strong><span class="field-hint">仍存放在{{source.warehouse}}</span></t-space>
      <span v-else class="field-hint">选择上方库存后自动带出新类型</span>
    </t-form-item>
    <t-form-item v-if="needsProvider" label="变更为" name="provider" required-mark
      :status="attempted&&!fields.provider?'error':undefined"
      :tips="attempted&&!fields.provider?'请选择供货方':'仅登记对方已预留、装点猫可独立调配的数量'">
      <div class="target-provider">
        <strong data-target>{{target}}</strong>
        <t-select v-model="fields.provider" placeholder="请选择供货方" clearable
          :options="p.providers.map(name=>({value:name,label:name}))"/>
      </div>
    </t-form-item>
    <t-form-item :label="label" name="quantity" required-mark :status="error?'error':undefined" :tips="error">
      <t-input v-if="conversion" v-model="fields.quantity" :suffix="p.unit" :placeholder="controlPlaceholder(label)"
        :status="error?'error':undefined" :aria-label="label" :input-props="{inputmode:'numeric'}" clearable/>
      <div v-else class="issue-quantity" @input.capture="guardQuantity($event,fields.quantity,quantityPattern)">
        <t-input ref="issueInput" v-model="fields.quantity" :placeholder="controlPlaceholder(label)" clearable
          :status="error?'error':undefined">
          <template v-if="source" #suffix>
            <span v-if="stocktake" id="count-difference" class="detail-secondary" aria-live="polite"
              :class="countFeedback.tone">{{countFeedback.text}}</span>
            <span v-else id="issue-limit" class="detail-secondary">/{{unheld(source)}}（可出库数）</span>
          </template>
        </t-input>
      </div>
    </t-form-item>
    <t-form-item label="备注" name="note">
      <t-input v-if="conversion" v-model="fields.note" placeholder="请输入备注（选填）" clearable/>
      <TTextarea v-else v-model="fields.note" :maxlength="200" :autosize="{}" placeholder="请输入备注"/>
    </t-form-item>
    <template v-if="conversionPreview" #after>
      <div class="stock-effect" aria-live="polite">
        <div class="effect-rows">
          <div class="change-line" v-for="part in conversionPreview.changes" :key="part.stockType">
            <span>{{part.stockType}}<span class="field-hint" v-if="part.provider"> · {{part.provider}}</span></span>
            <span class="change-numbers" data-preview>
              <span>{{part.before}}</span><t-icon name="arrow-right" aria-label="变为"/><strong>{{part.after}}</strong>
            </span>
          </div>
        </div>
        <div class="effect-site">
          <span>{{conversionPreview.warehouse}}</span>
          <strong>该规格总库存 {{conversionPreview.totalAfter}}，数量不变</strong>
        </div>
      </div>
    </template>
  </AdminFormDialog>
</template>

<style scoped>
.issue-balance, .issue-counts {
  display:flex; align-items:center; flex-wrap:wrap;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-xl);
}
.issue-balance { width:100%; justify-content:space-between; }
.issue-counts>span, #issue-limit, #count-difference { white-space:nowrap; font-variant-numeric:tabular-nums; }
.count-gain { color:var(--td-success-color-active); }
.count-loss { color:var(--td-warning-color-active); }
.issue-quantity { width:100%; min-width:0; }
.target-provider { display:flex; align-items:center; gap:var(--td-comp-margin-l); width:100%; }
.target-provider strong { white-space:nowrap; }
.stock-operation .source-grid { grid-template-columns: 28% 30% 14% 14% 14%; }
.stock-operation .source-grid > :last-child { text-align:left; }
.stock-operation .source-choice { grid-template-columns: 48px minmax(0,1fr); padding:6px 12px; }
.stock-operation .source-titles { padding:0 12px 6px 60px; }
.stock-operation .source-group { max-height:min(29vh,248px); overflow-y:auto; }
.stock-operation .unavailable { cursor:not-allowed; }
.unavailable .source-grid, .unavailable:hover { color:var(--td-text-color-disabled); }
.source-grid small { display:block; font:var(--td-font-body-small); color:var(--td-text-color-secondary); }
.zero-qty { color:var(--td-warning-color); }
.stock-operation .change-numbers strong { min-width:2.5em; }
@media(max-height:880px) {
  .stock-operation .form-product { margin-bottom:14px; padding-bottom:14px; }
  .stock-operation .choose-source { margin-bottom:14px; }
  .stock-operation .source-choice { padding-block:4px; }
  .stock-operation .stock-effect { padding-block:10px; }
  .stock-operation .effect-site { margin-top:6px; padding-top:6px; }
}
</style>
