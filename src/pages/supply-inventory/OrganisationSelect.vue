<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Tabs as TTabs, TabPanel as TTabPanel } from 'tdesign-vue-next'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { directories, useDirectory, type Directory } from './locations'

const {lookup,organisations}=useDirectory()
const props=defineProps<{title:'供货方'|'存放单位';modelValue:string}>()
const emit=defineEmits<{'update:modelValue':[value:string]}>()
const current=computed(()=>lookup(props.modelValue))
const active=ref<Directory>(current.value?.kind??'供应商')
const opened=ref(false)
const keyword=ref('')
const options=computed(()=>organisations.filter(item=>item.kind===active.value))

function resetTab(){
  active.value=current.value?.kind??'供应商'
  keyword.value=''
}
watch(current,resetTab)
function setOpen(visible:boolean){
  opened.value=visible
  if(!visible) resetTab()
}
function changeTab(tab:string|number){
  if(tab==='供应商'||tab==='租户') active.value=tab
}
function moveTab(event:KeyboardEvent){
  if(!opened.value||keyword.value||event.isComposing) return
  if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault()
    changeTab(active.value==='供应商'?'租户':'供应商')
  }
}
</script>

<template>
  <t-select :value="modelValue" @change="emit('update:modelValue',String($event??''))"
    filterable clearable v-model:input-value="keyword" :placeholder="controlPlaceholder(title,'select')"
    :aria-label="title" @keydown.capture="moveTab" @popup-visible-change="setOpen">
    <template #panelTopContent>
      <div data-directories :aria-label="title+'类别'" role="tablist" @mousedown.prevent>
        <TTabs :value="active" @change="changeTab">
          <TTabPanel v-for="directory in directories" :key="directory" :value="directory">
            <template #label>
              <span role="tab" :aria-selected="directory===active">{{directory}}</span>
            </template>
          </TTabPanel>
        </TTabs>
      </div>
    </template>
    <t-option v-for="item in options" :key="item.key" :value="item.key"
      :label="title==='供货方'?item.label:item.name" :title="item.label">
      <span class="organisation-row">
        <span>{{item.name}}</span>
        <span v-if="item.tenantType" class="tenant-kind">{{item.tenantType}}</span>
      </span>
    </t-option>
    <template #empty>未找到匹配的{{active}}</template>
  </t-select>
</template>

<style scoped>
.organisation-row { display:flex; align-items:center; justify-content:space-between; gap:var(--td-comp-margin-m); }
.tenant-kind { flex:none; font:var(--td-font-body-small); color:var(--td-text-color-secondary); }
</style>
