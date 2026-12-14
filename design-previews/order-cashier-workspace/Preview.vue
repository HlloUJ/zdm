<template>
  <div class="cashier-preview">
    <Cashier v-if="open" :key="version" :example="example" @exit="open = false" @order-created="startCashier(false)">
      <template #preview-tools>
        <t-button v-if="!capture" size="small" theme="default" variant="outline" @click="toggleExample">
          {{ exampleButtonText }}
        </t-button>
      </template>
    </Cashier>
    <div v-else class="preview-closed">
      <h1>收银台预览</h1>
      <t-button @click="open = true">打开收银台</t-button>
      <t-button v-if="!capture" theme="default" variant="text" @click="toggleExample">{{ exampleButtonText }}</t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import Cashier from './Cashier.vue';

const params = new URLSearchParams(location.search);
const capture = params.has('capture');
const version = ref(0);
const example = ref(!params.has('empty'));
const open = ref(true);
const exampleButtonText = computed(() => example.value ? '从空单体验' : '恢复示例订单');

function toggleExample() {
  startCashier(!example.value);
}
function startCashier(withExample: boolean) {
  example.value = withExample;
  version.value += 1;
  open.value = true;
}
</script>
