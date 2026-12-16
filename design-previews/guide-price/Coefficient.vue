<template>
  <t-form :data="item" :label-width="withLabel ? '80px' : '0'" label-align="left"
    class="coefficient" :prevent-submit-default="true">
    <t-form-item name="draft" :required-mark="!!withLabel" :label="withLabel ? '价格系数' : ''">
      <DecimalInput v-model="item.draft" theme="normal" large-number :decimal-places="2"
        :aria-label="item.label+'价格系数'" placeholder="请输入价格系数" style="width:100%"
        :status="item.error ? 'error' : undefined" :tips="item.error"
        @change="item.error=''" @blur="check" />
    </t-form-item>
  </t-form>
</template>
<script setup lang="ts">
import DecimalInput from '@/components/DecimalInput.vue';
const props = defineProps<{item:{label:string; draft:string; error:string};withLabel?:boolean}>();
function check() {
  const row = props.item;
  row.error = !row.draft ? '请输入价格系数' : Number(row.draft)<1 ? '价格系数不能小于1.00' : '';
}
</script>
<style scoped>
/* The surrounding grid already reserves space for feedback. */
.coefficient { min-width:0; width:100%; margin-bottom:calc(-1 * var(--td-line-height-body-medium)); }
</style>
