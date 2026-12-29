<script setup lang="ts">
import { computed, nextTick, ref, watchEffect } from 'vue'
import { guardQuantity } from '../simple/positiveQuantity'
import { purchaseLabel } from '../simple/distribution'
import { useAllocation, type Line, type Drop } from './draft'

const props = defineProps<{ line:Line; drop:Drop }>()
const b=useAllocation()
const model=computed({
  get:()=>props.drop.amounts[props.line.key]||'',
  set:(s:string)=>{ props.drop.amounts[props.line.key]=s },
})
const max=computed(()=>b.allowance(props.drop,props.line))
const exhausted=computed(()=>!model.value && max.value===0 && !b.blocked(props.drop,props.line))
const disabled=computed(()=>exhausted.value || b.blocked(props.drop,props.line))
const invalid=computed(()=>!!model.value && Number(model.value)>max.value)
const field=ref<{inputRef?:HTMLInputElement}>()
const key=ref(0)
const id=computed(()=>'alloc-'+props.drop.id+'-'+props.line.key)
watchEffect(()=>{
  const input=field.value?.inputRef
  if(!input) return
  input.id=id.value
  input.inputMode='numeric'
  const label=[props.line.warehouse,purchaseLabel(props.line.stockType),props.line.provider,b.name(props.drop),'调拨数量']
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
    <div @input.capture="guardQuantity($event,model)" @compositionend.capture="guardQuantity($event,model)" @input="inputEvent">
      <t-input ref="field" :key="key" clearable v-model="model" :disabled="disabled" @clear="clear"
        :status="invalid?'error':undefined" :placeholder="exhausted?'已分配完':disabled?'不可调拨':'请输入数量'">
        <template #suffix>
          <span class="alloc-max" :id="id+'-max'" :title="'本格最多可填 '+max+' '+b.unit"><template v-if="!disabled">最多 {{max}}</template></span>
        </template>
      </t-input>
    </div>
    <span v-if="invalid" class="error" :id="id+'-error'" role="alert">累计超出可售库存</span>
  </div>
</template>
