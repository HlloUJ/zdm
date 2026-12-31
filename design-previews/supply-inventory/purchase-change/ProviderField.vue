<script setup lang="ts">
import { ErrorTriangleFilledIcon } from 'tdesign-icons-vue-next'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import '../receipt-direct/styles.css'
import '../receipt-split/split.css'

const provider = defineModel<string>({ required: true })
defineProps<{ invalid: boolean }>()
</script>

<template>
  <t-form-item label="供应商" name="provider" required-mark
    :status="invalid ? 'error' : undefined" :data-form-error="invalid">
    <div class="provider-control direct split-receipt">
      <OrganisationSelect v-model="provider" title="供货方" data-provider
        placeholder="请选择供应商" aria-label="供应商" aria-describedby="reservation-notice"
        :status="invalid ? 'error' : undefined"/>
      <div class="provider-feedback">
        <span v-if="invalid" class="error" role="alert">请选择供应商</span>
        <div id="reservation-notice" class="notice">
          <ErrorTriangleFilledIcon aria-hidden="true"/>请确认供货方已将未购买的商品单独预留给装点猫，不再销售给其他客户。
        </div>
      </div>
    </div>
  </t-form-item>
</template>

<style scoped>
.provider-control { width: 100%; }
</style>
