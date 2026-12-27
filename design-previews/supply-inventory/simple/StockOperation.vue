<script setup lang="ts">
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue'
import { AdminFormDialog } from '@/components/foundation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { count, external, own, positions, preview, save, stockTypes, unheld,
  type Change, type Operation, type Request, type Sku } from './stock'
import Product from './Product.vue'

const props=defineProps<{p:Sku; action:Operation}>()
const emit=defineEmits<{close:[];done:[p:Sku,change:Change]}>()
const inbound=props.action==='入库'
const conversion=props.action==='库存类型变更'
const label=conversion?'变更数量':props.action+'数量'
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
const fields=reactive({stockType:'',provider:'',warehouse:'',quantity:'',note:'',
  index:possible.length===1 ? stock.indexOf(possible[0]) : -1})
const source=computed(()=>inbound
  ? props.p.bins.find(b=>b.warehouse===fields.warehouse && b.stockType===fields.stockType
    && b.provider===(fields.stockType===own?'':fields.provider))
  : stock[fields.index])
const target=computed(()=>source.value?.stockType===own?external:own)
const needsProvider=computed(()=>inbound ? fields.stockType===external
  : conversion && source.value && target.value===external)
watch(needsProvider,()=>{fields.provider=''})
const attempted=ref(false)
const error=computed(()=>{
  if(!fields.quantity) return attempted.value?controlPlaceholder(label):''
  const n=Number(fields.quantity)
  if(!/^\d+$/.test(fields.quantity) || !Number.isSafeInteger(n) || n<1) return '请输入大于 0 的整数'
  const bin=source.value
  if(!inbound && bin && n>unheld(bin)) {
    const held=bin.locked?'已锁定 '+bin.locked+' '+props.p.unit+'，':''
    return held+'本次最多'+limitLabel+' '+unheld(bin)+' '+props.p.unit+'，请减少数量'
  }
  if(inbound && !Number.isSafeInteger(n+count(props.p))) return '数量过大，请核对后再填写'
  return ''
})
const request=computed<Request|null>(()=>{
  if(!source.value || error.value || !fields.quantity || (needsProvider.value&&!fields.provider)) return null
  return {action:props.action,source:source.value,amount:Number(fields.quantity),toProvider:fields.provider}
})
const result=computed(()=>request.value && preview(props.p,request.value))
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
  <AdminFormDialog :visible="true" :header="action" :data="fields" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" :confirm-btn="{disabled:!!error && !!fields.quantity}"
    :width="inbound?'min(574px,94vw)':'min(658px,94vw)'" :label-width="96"
    :dialog-style="{maxHeight:'calc(100vh - 96px)',display:'flex',flexDirection:'column'}"
    :close-on-overlay-click="false" dialog-class-name="stock-dialog stock-operation" @confirm="confirm" @close="emit('close')">
    <div class="form-product"><Product :p="p" details/></div>
    <t-form-item v-if="inbound" label="库存类型" name="stockType" required-mark
      :status="attempted&&!fields.stockType?'error':undefined" :tips="attempted&&!fields.stockType?'请选择库存类型':''">
      <t-radio-group v-model="fields.stockType" class="choose-type" aria-label="库存类型">
        <t-radio v-for="type in stockTypes" :key="type" :value="type">{{type}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <template v-else>
      <t-form-item v-if="selectSource" label="选择库存" name="index" required-mark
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
    </template>
    <t-form-item v-if="needsProvider" :label="conversion?'变更为':'供货方'" name="provider" required-mark
      :status="attempted&&!fields.provider?'error':undefined"
      :tips="attempted&&!fields.provider?'请选择供货方':'仅登记对方已预留、装点猫可独立调配的数量'">
      <div class="target-provider">
        <strong v-if="conversion" data-target>{{target}}</strong>
        <t-select v-model="fields.provider" placeholder="请选择供货方" clearable
          :options="p.providers.map(name=>({value:name,label:name}))"/>
      </div>
    </t-form-item>
    <t-form-item v-if="inbound" label="存放位置" name="warehouse" required-mark
      :status="attempted&&!fields.warehouse?'error':undefined" :tips="attempted&&!fields.warehouse?'请选择存放位置':''">
      <t-radio-group v-model="fields.warehouse" class="choose-site" aria-label="存放位置">
        <t-radio v-for="w in p.warehouses" :key="w" :value="w">{{w}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item :label="label" name="quantity" required-mark :status="error?'error':undefined" :tips="error">
      <t-input v-model="fields.quantity" :suffix="p.unit" :placeholder="controlPlaceholder(label)"
        :status="error?'error':undefined" :aria-label="label" :input-props="{inputmode:'numeric'}" clearable/>
    </t-form-item>
    <t-form-item label="备注" name="note">
      <t-input v-model="fields.note" placeholder="请输入备注（选填）" clearable/>
    </t-form-item>
    <template #after>
      <div v-if="result" class="stock-effect" aria-live="polite">
        <div class="effect-rows">
          <div class="change-line" v-for="part in result.changes" :key="part.stockType">
            <span>{{part.stockType}}<span class="field-hint" v-if="part.provider"> · {{part.provider}}</span></span>
            <span class="change-numbers" data-preview>
              <span>{{part.before}}</span><t-icon name="arrow-right" aria-label="变为"/><strong>{{part.after}}</strong>
            </span>
          </div>
        </div>
        <div class="effect-site">
          <span>{{result.warehouse}}</span>
          <strong v-if="conversion">该规格总库存 {{result.totalAfter}}，数量不变</strong>
          <span v-else class="change-numbers">该规格总库存<span>{{result.totalBefore}}</span><t-icon name="arrow-right" aria-label="变为"/><strong>{{result.totalAfter}}</strong></span>
        </div>
      </div>
    </template>
  </AdminFormDialog>
</template>

<style scoped>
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
