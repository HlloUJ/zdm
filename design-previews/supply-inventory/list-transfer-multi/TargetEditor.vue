<script setup lang="ts">
import { computed, ref, nextTick, onMounted } from 'vue'
import { Cascader as TCascader } from 'tdesign-vue-next'
import { LocationIcon } from 'tdesign-icons-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { chinaRegionKeys, chinaRegionOptions } from '@/utils/chinaRegions'
import { fieldFeedback } from '@/utils/formValidation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { places } from '../receipt/locations'
import { useTransferLocation } from '../simple/transferLocation'
import { useAllocation } from './draft'

const b=useAllocation()
const edit=b.editing!
const { draft, partner, custodian, siteTitle, manual, knownAddress, options:allOptions, destination, errors } = useTransferLocation(b.product)
const form=ref<InstanceType<typeof AdminFormDialog>>()
const attempted=ref(false)
const changing=!!edit.current?.to
const action=operationConfirmation(changing?'选择':'添加')
const options=computed(()=>allOptions.value.filter(({value})=>{
  if(!draft.place||value==='其他') return true
  const to={place:draft.place,organisation:draft.organisation,site:value,address:''}
  return !b.conflict(to,edit.from,edit.current)
}))
const conflict=computed(()=>destination.value ? b.conflict(destination.value,edit.from,edit.current) : '')
function feedback(field:keyof typeof draft) {
  const other=field===(manual.value?'street':'site') && conflict.value
  const message=other || (attempted.value && errors.value[field])
  return fieldFeedback(!!message,message||'')
}
function submit() {
  attempted.value=true
  if(!destination.value || Object.keys(errors.value).length || conflict.value) {
    rejectFormSubmission(form.value)
    return
  }
  const id=b.destination(destination.value,manual.value ? {regionCode:draft.regionCode,street:draft.street} : undefined)
  if (!id) return
  // Wait for the restored note to autosize before measuring the destination list.
  requestAnimationFrame(()=>{
    const row=document.querySelector('.allocation-dialog [data-drop="'+id+'"]')
    row?.scrollIntoView({block:'nearest'})
    row?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({preventScroll:true})
  })
}
onMounted(async()=>{
  const to=edit.current?.to
  if(!to) return
  draft.place=to.place
  await nextTick()
  draft.organisation=to.organisation
  await nextTick()
  draft.site=to.site
  await nextTick()
  if (to.site==='其他') {
    draft.regionCode=edit.current?.manual?.regionCode??''
    draft.street=edit.current?.manual?.street??''
  }
})
</script>

<template>
  <AdminFormDialog ref="form" visible :header="changing?'更换调入地点':'添加调入地点'" :data="draft"
    :confirmation="action" confirm-function="submit" width="min(644px,94vw)" form-layout="custom"
    dialog-class-name="stock-dialog alloc-editor" :dialog-style="{maxHeight:'calc(100dvh - 48px)',display:'flex',flexDirection:'column'}"
    close-on-overlay-click @close="b.editing=undefined" @confirm="submit">
    <div class="alloc-from">调出位置<span>{{edit.from}}</span></div>
    <t-form-item label="调入地点" name="place" required-mark v-bind="feedback('place')">
      <t-radio-group v-model="draft.place" aria-label="调入地点" data-place>
        <t-radio v-for="place in places" :key="place" :value="place">{{place}}</t-radio>
      </t-radio-group>
    </t-form-item>
    <t-form-item label="详细位置" name="site" required-mark v-bind="feedback('site')">
      <div class="alloc-destination">
        <div class="alloc-pickers">
          <OrganisationSelect v-if="partner" title="存放单位" data-organisation v-model="draft.organisation"/>
          <t-select :key="draft.place+'-'+draft.organisation" v-model="draft.site" clearable filterable
            :disabled="!draft.place || (partner&&!custodian)" :options="options" data-site
            :placeholder="draft.place?controlPlaceholder(siteTitle,'select'):'请先选择调入地点'">
            <template #empty>{{options.length?'未找到匹配地点':'暂无其他可选的调入地点'}}</template>
          </t-select>
        </div>
        <div v-if="knownAddress" class="alloc-address" aria-live="polite" data-address>
          <LocationIcon/><span>{{knownAddress}}</span>
        </div>
      </div>
    </t-form-item>
    <template v-if="manual">
      <t-form-item label="省市区" name="regionCode" required-mark v-bind="feedback('regionCode')">
        <TCascader v-model="draft.regionCode" :options="chinaRegionOptions" :keys="chinaRegionKeys"
          clearable filterable placeholder="请选择省市区" data-region/>
      </t-form-item>
      <t-form-item label="详细地址" name="street" required-mark v-bind="feedback('street')">
        <t-input v-model="draft.street" clearable :maxlength="200" placeholder="请输入详细地址"/>
      </t-form-item>
    </template>
  </AdminFormDialog>
</template>
