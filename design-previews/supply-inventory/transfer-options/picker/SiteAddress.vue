<script setup lang="ts">
import { computed, reactive } from 'vue'
import { Cascader as TCascader } from 'tdesign-vue-next'
import { AdminFormDialog } from '@/components/foundation'
import { formConfirmation } from '@/components/foundation/actions/confirmation'
import { chinaRegionKeys, chinaRegionOptions, getChinaRegionLabel } from '@/utils/chinaRegions'
import type { AddressParts, Choice } from './directory'

const props=defineProps<{location:Choice;placeLabel:string}>()
const emit=defineEmits<{save:[parts:AddressParts];cancel:[]}>()
const previous=props.location.manualAddress
const form=reactive({region:previous?.region ?? '',street:previous?.street ?? ''})
const region=computed(()=>getChinaRegionLabel(form.region))
const disabled=computed(()=>!region.value || !form.street.trim())
function save(){
  if(!disabled.value) emit('save',{region:form.region,street:form.street.trim()})
}
</script>

<template>
  <AdminFormDialog visible :header="previous?'修改详细地址':'补充详细地址'" dialog-class-name="site-address-dialog" :data="form"
    width="min(480px, var(--picker-max))" :confirmation="formConfirmation('edit')" confirm-function="submit"
    :confirm-btn="{disabled}" close-on-overlay-click @close="emit('cancel')" @confirm="save">
    <t-form-item :label="placeLabel">
      <div class="address-location">{{location.target.site}}<small v-if="location.owner">{{location.owner}}</small></div>
    </t-form-item>
    <t-form-item label="省市区" required-mark>
      <TCascader v-model="form.region" :options="chinaRegionOptions" :keys="chinaRegionKeys"
        clearable filterable placeholder="请选择省市区"/>
    </t-form-item>
    <t-form-item label="详细地址" required-mark>
      <t-input v-model="form.street" clearable :maxlength="200" placeholder="请输入详细地址" @keydown.enter.prevent="!$event.isComposing && save()"/>
    </t-form-item>
  </AdminFormDialog>
</template>
