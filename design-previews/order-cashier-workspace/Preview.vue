<template>
  <div class="cashier-preview">
    <header v-if="!capture" class="preview-controls">
      <span class="preview-controls__title">收银台设计预览</span>
      <t-button theme="default" variant="outline" @click="toggleExample">
        {{ example ? '从空单体验' : '恢复示例订单' }}
      </t-button>
    </header>

    <Cashier v-if="open" :key="version" :example="example" @exit="open = false" />
    <div v-else class="preview-closed">
      <h1>收银台预览</h1>
      <t-button @click="open = true">打开收银台</t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import Cashier from './Cashier.vue';

const params = new URLSearchParams(location.search);
const capture = params.has('capture');
const version = ref(0);
const example = ref(!params.has('empty'));
const open = ref(true);

function toggleExample() {
  example.value = !example.value;
  version.value += 1;
  open.value = true;
}
</script>
