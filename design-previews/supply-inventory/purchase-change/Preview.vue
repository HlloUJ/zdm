<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { RadioGroup as TRadioGroup, RadioButton as TRadioButton, Button as TButton } from 'tdesign-vue-next'
import { variants } from './fixtures'
import PurchaseDialog from './PurchaseDialog.vue'

const hash = ref(location.hash.slice(1))
const index = computed(() => hash.value.split('/')[0])
const variant = computed(() => variants.find(item => item.id === index.value) ?? variants[0])
const toUnpaid = computed(() => hash.value.split('/')[1] !== 'paid')
const opened = ref(true)
const saved = ref(false)
function change(id: string, unpaid: boolean) {
  location.hash = id + (unpaid ? '/unpaid' : '/paid')
  opened.value = true
}
function readHash() {
  hash.value = location.hash.slice(1)
  opened.value = true
  saved.value = false
}
window.addEventListener('hashchange', readHash)
onUnmounted(() => window.removeEventListener('hashchange', readHash))
function close(didSave: boolean) {
  saved.value = didSave
  opened.value = false
}
</script>

<template>
  <!-- These two selectors belong to the review surface, outside of the actual dialog. -->
  <nav class="preview-controls" aria-label="设计稿预览">
    <TRadioGroup variant="default-filled" :value="variant.id" aria-label="切换版式"
      @change="id => change(String(id), toUnpaid)">
      <TRadioButton v-for="v of variants" :key="v.id" :value="v.id" :title="v.title">
        {{ v.id }}<span class="variant-name"> {{ v.title }}</span>
      </TRadioButton>
    </TRadioGroup>
    <TRadioGroup variant="default-filled" :value="toUnpaid ? 'unpaid' : 'paid'" aria-label="模拟变更方向"
      @change="target => change(variant.id, target === 'unpaid')">
      <TRadioButton value="unpaid">转未购买</TRadioButton>
      <TRadioButton value="paid">转已购买</TRadioButton>
    </TRadioGroup>
  </nav>
  <PurchaseDialog v-if="opened" :key="hash" :variant="variant" :to-unpaid="toUnpaid" @close="close"/>
  <div v-else class="preview-reopen">
    <span v-if="saved">模拟保存成功</span>
    <TButton @click="opened = true">重新打开购买变更</TButton>
  </div>
</template>

<style scoped>
.preview-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--td-comp-margin-l);
  position: fixed;
  inset: var(--td-comp-margin-m) 0 auto;
  z-index: 2600;
}
.preview-reopen {
  display: grid;
  place-items: center;
  align-content: center;
  gap: var(--td-comp-margin-l);
  height: 100%;
}
@media (max-width: 820px) {
  .variant-name { display: none; }
}
@media (max-width: 440px) {
  .preview-controls { flex-wrap: wrap; gap: var(--td-comp-margin-xs); }
}
</style>
