<script setup lang="ts">
import { computed, nextTick, ref, watchEffect } from 'vue'
import { guardQuantity } from '../simple/positiveQuantity'
import { purchaseLabel } from '../simple/distribution'
import { useAllocation, wizard, type Line, type Drop } from './draft'

const props = defineProps<{ line:Line; drop?:Drop; compact?:boolean }>()
const b=useAllocation()
const model=computed({
  get:()=>props.drop ? props.drop.amounts[props.line.key]||'' : props.line.goal,
  set:(s:string)=>{ if(props.drop) props.drop.amounts[props.line.key]=s; else props.line.goal=s },
})
const max=computed(()=>props.drop?b.allowance(props.drop,props.line):props.line.limit)
const self=computed(()=>props.drop?.to && b.name(props.drop)===props.line.warehouse)
const exhausted=computed(()=>props.drop && !model.value && max.value===0 && !b.blocked(props.drop,props.line))
const disabled=computed(()=>exhausted.value || (props.drop?b.blocked(props.drop,props.line):!props.line.limit))
const invalid=computed(()=>!!model.value && Number(model.value)>max.value)
const message=computed(()=>props.drop && wizard?'累计超出计划数量':props.drop?'累计超出可调拨数':'超出可调拨数')
const field=ref<{inputRef?:HTMLInputElement}>()
const key=ref(0)
const id=computed(()=>'alloc-'+(props.drop?.id??'plan')+'-'+props.line.key)
watchEffect(()=>{
  const input=field.value?.inputRef
  if(!input) return
  input.id=id.value
  input.inputMode='numeric'
  const label=[props.line.warehouse,purchaseLabel(props.line.stockType),props.line.provider,props.drop&&b.name(props.drop),'调拨数量']
  input.setAttribute('aria-label',label.filter(Boolean).join(' · '))
  input.setAttribute('aria-invalid',String(invalid.value))
  input.setAttribute('aria-describedby',id.value+'-max'+(invalid.value?' '+id.value+'-error':''))
},{flush:'post'})
function inputEvent(event:Event) {
  if(!disabled.value && event.target instanceof HTMLInputElement && event.target.value!==model.value) model.value=event.target.value
}
async function clear(){
  model.value=''
  key.value++
  await nextTick()
  field.value?.inputRef?.focus({preventScroll:true})
}
</script>
<template>
  <div class="alloc-amount" :data-amount="id" :data-invalid="invalid||undefined">
    <span v-if="self" class="alloc-sub">同一地点</span>
    <div v-else @input.capture="guardQuantity($event,model)" @compositionend.capture="guardQuantity($event,model)" @input="inputEvent">
      <t-input ref="field" :key="key" clearable v-model="model" :disabled="disabled" @clear="clear"
        :status="invalid?'error':undefined" :placeholder="exhausted?'已分配完':disabled?'不可调拨':compact?'请输入数量':'请输入调出数量'">
        <template #suffix>
          <span class="alloc-max" :id="id+'-max'" :title="'本格最多可填 '+max+' '+b.unit"><template v-if="!disabled">{{compact?'最多 ':'/ '}}{{max}}<span v-if="!compact">（可调拨数）</span></template></span>
        </template>
      </t-input>
    </div>
    <span v-if="invalid" class="error" :id="id+'-error'" role="alert">{{message}}</span>
  </div>
</template>
