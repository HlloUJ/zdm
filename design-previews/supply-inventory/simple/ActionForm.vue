<script setup lang="ts">
import {computed,reactive,ref} from 'vue'
import {AdminFormDialog} from '@/components/foundation'
import {controlPlaceholder} from '@/utils/controlPlaceholder'
import {count, unheld, occupied, platform, preview, save, type Sku, type Action, type Change} from './model'
import Product from './Product.vue'
import Effect from './Effect.vue'
const props=defineProps<{p:Sku;action:Action}>()
const emit=defineEmits<{close:[];done:[p:Sku,change:Change]}>()
const inbound=props.action==='入库', transfer=props.action==='变更货主'
const label=transfer?'变更数量':props.action+'数量'
const stock=occupied(props.p).filter(b=>unheld(b)>0)
const fields=reactive({owner:'',warehouse:'',source:stock.length===1?0:-1,quantity:'',note:''})
const source=computed(()=>inbound?fields:stock[fields.source])
const target=computed(()=>!source.value?'':source.value.owner===platform?props.p.supplier:platform)
const attempted=ref(false)
const error=computed(()=>{
  if(!fields.quantity) return attempted.value?controlPlaceholder(label):''
  const n=Number(fields.quantity)
  if(!/^\d+$/.test(fields.quantity) || !Number.isSafeInteger(n) || n<1) return '请输入大于 0 的整数'
  const bin=stock[fields.source]
  if(!inbound && bin && n>unheld(bin)) {
    if (bin.locked) return '已锁定 '+bin.locked+' '+props.p.unit+'，本次最多可出库 '+unheld(bin)+' '+props.p.unit+'，请减少数量'
    return '所选货主在这个仓库只有 '+bin.quantity+' '+props.p.unit+'，请减少数量'
  }
  if(inbound && !Number.isSafeInteger(n+count(props.p))) return '数量过大，请核对后再填写'
  return ''
})
const result=computed(()=>{
  if(!source.value || error.value) return null
  return preview(props.p,props.action,source.value.owner,source.value.warehouse,Number(fields.quantity))
})
let saved=false
function confirm(){
  attempted.value=true
  if(saved || !result.value) return
  const change=save(props.p,result.value,fields.note)
  if(!change) return
  saved=true
  emit('done',props.p,change)
}
</script>
<template>
  <AdminFormDialog :visible="true" :header="action" :data="fields" confirm-function="save"
    :confirmation="{kind:'form',mode:'edit'}" :confirm-btn="{disabled:!!error && !!fields.quantity}"
    :width="inbound?'min(510px, 94vw)':'min(548px, 94vw)'" :label-width="92"
    :close-on-overlay-click="false" dialog-class-name="stock-dialog" @confirm="confirm" @close="emit('close')">
    <div class="form-product"><Product :p="p" details/></div>
    <template v-if="inbound">
      <t-form-item label="货主" name="owner" required-mark :status="attempted&&!fields.owner?'error':undefined"
        :tips="attempted&&!fields.owner?'请选择货主':''">
        <t-radio-group v-model="fields.owner" class="choose-owner" aria-label="货主">
          <t-radio :value="platform">{{platform}}</t-radio>
          <t-radio :value="p.supplier">{{p.supplier}}</t-radio>
        </t-radio-group>
      </t-form-item>
      <t-form-item label="存放仓库" name="warehouse" required-mark :status="attempted&&!fields.warehouse?'error':undefined"
        :tips="attempted&&!fields.warehouse?'请选择存放仓库':''">
        <t-radio-group v-model="fields.warehouse" class="choose-site" aria-label="存放仓库">
          <t-radio v-for="w in p.warehouses" :key="w" :value="w">{{w}}</t-radio>
        </t-radio-group>
      </t-form-item>
    </template>
    <template v-else>
      <div class="choose-source">
        <div class="source-grid source-titles"><span>存放仓库</span><span>{{transfer?'原货主':'货主'}}</span><span>{{p.specId && !transfer?'可出库数量':'现有库存'}}</span></div>
        <t-radio-group v-model="fields.source" aria-label="选择库存" class="source-group">
          <div v-for="(b,i) in stock" :key="i" class="source-choice" :class="{selected:i===fields.source}" @click="fields.source=i">
            <t-radio :value="i" :aria-label="[b.warehouse,b.owner,unheld(b)+p.unit].join(' ')" />
            <div class="source-grid"><span>{{b.warehouse}}</span><span>{{b.owner}}</span><strong>{{unheld(b)}} {{p.unit}}</strong></div>
          </div>
        </t-radio-group>
        <div role="alert" class="source-invalid" v-if="attempted&&!source">请选择要{{action}}的库存</div>
      </div>
      <t-form-item v-if="transfer" label="新货主">
        <div class="automatic-owner" v-if="source">
          <strong>{{target}}</strong><span>货仍放在{{source.warehouse}}</span>
        </div>
        <span class="field-hint" v-else>选择原货主后自动带出</span>
      </t-form-item>
    </template>
    <t-form-item :label="label" name="quantity" required-mark :status="error?'error':undefined" :tips="error">
      <t-input v-model="fields.quantity" :suffix="p.unit" :placeholder="controlPlaceholder(label)"
        :status="error?'error':undefined" :aria-label="label" :input-props="{inputmode:'numeric'}" clearable/>
    </t-form-item>
    <t-form-item label="备注" name="note">
      <t-input v-model="fields.note" placeholder="请输入备注（选填）" clearable/>
    </t-form-item>
    <template #after>
      <div aria-live="polite" v-if="result" class="draft-result">
        <Effect :change="result" :unit="p.unit"/>
      </div>
    </template>
  </AdminFormDialog>
</template>

<style scoped>
.choose-source {margin-bottom:var(--td-comp-margin-xxl)}
.source-group {display:grid;width:100%;gap:4px}
.source-grid {display:grid;grid-template-columns:44% 33% 23%;align-items:center;flex:1;min-width:0;color:var(--td-text-color-primary)}
.source-grid>:last-child {text-align:right}
.source-titles {padding:0 14px 8px 62px;font:var(--td-font-body-small);color:var(--td-text-color-secondary)}
.source-choice {display:grid;grid-template-columns:48px minmax(0,1fr);align-items:center;cursor:pointer;padding:10px 14px;border-radius:var(--td-radius-default)}
.source-choice:not(.selected):hover {background:var(--td-bg-color-container-hover)}
.source-choice.selected {background:var(--td-brand-color-light)}
.source-invalid {font:var(--td-font-body-small);color:var(--td-error-color);margin-top:6px}
@media(max-height:840px) {
  .source-choice {padding-block:5px}
  .source-group {gap:2px}
}
@media(max-width:650px) {
  .source-choice {padding-inline:6px;grid-template-columns:30px minmax(0,1fr)}
  .source-titles {padding-inline:36px 6px}
}
</style>
