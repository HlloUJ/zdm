<script setup lang="ts">
import { fieldFeedback } from '@/utils/formValidation'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'

const provider = defineModel<string>({ required: true })
defineProps<{ invalid: boolean }>()
</script>

<template>
  <t-form-item label="供应商" name="provider" required-mark
    v-bind="fieldFeedback(invalid, '请选择供应商', '仅登记对方已预留、装点猫可独立调配的数量')">
    <OrganisationSelect v-model="provider" title="供货方" data-provider
      placeholder="请选择供应商" aria-label="供应商" :status="invalid ? 'error' : undefined"/>
  </t-form-item>
</template>
