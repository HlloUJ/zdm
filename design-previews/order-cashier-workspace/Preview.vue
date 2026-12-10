<template>
  <div class="cashier-preview" :class="{ 'cashier-preview--capture': capture }">
    <nav v-if="!capture" class="preview-controls" aria-label="方案预览">
      <span class="preview-controls__title">收银台设计预览</span>
      <t-radio-group
        :value="plan"
        :options="plans.map(({ name, id }) => ({ value: id, label: id + ' ' + name }))"
        theme="button"
        variant="outline"
        aria-label="切换方案"
        @change="choosePlan"
      />
      <t-button theme="default" variant="outline" @click="toggleExample">
        {{ example ? '从空单体验' : '恢复示例订单' }}
      </t-button>
    </nav>

    <Cashier v-if="open" :key="plan + '-' + version" :plan="plan" :example="example" @exit="open = false" />
    <div v-else class="preview-closed">
      <h1>收银台预览</h1>
      <t-button @click="open = true">打开收银台</t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import Cashier from './Cashier.vue';
import { plans, type PlanId } from './model';

const capture = new URLSearchParams(location.search).has('capture');
const planFromHash = (): PlanId => plans.find((option) => '#' + option.id === location.hash)?.id ?? '01';
const plan = ref(planFromHash());
const version = ref(0);
const example = ref(true);
const open = ref(true);

function choosePlan(value: PlanId) {
  plan.value = value;
  location.hash = value;
  open.value = true;
}
function toggleExample() {
  example.value = !example.value;
  version.value += 1;
  open.value = true;
}
function syncHash() {
  plan.value = planFromHash();
  open.value = true;
}
onMounted(() => window.addEventListener('hashchange', syncHash));
onBeforeUnmount(() => window.removeEventListener('hashchange', syncHash));
</script>
