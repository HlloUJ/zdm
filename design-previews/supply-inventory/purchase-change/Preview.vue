<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { RadioGroup as TRadioGroup, RadioButton as TRadioButton, Button as TButton } from 'tdesign-vue-next'
import PurchaseDialog from './PurchaseDialog.vue'
import { line, product } from './fixtures'

const readDirection = () => location.hash.split('/')[1] === 'paid' ? 'paid' : 'unpaid'
const direction = ref(readDirection())
const opened = ref(true)
const saved = ref(false)
function change(target: string | number | boolean) {
  location.hash = '02/' + target
  opened.value = true
}
function readHash() {
  direction.value = readDirection()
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
  <!-- Review-only switch between two independent inventory lines. -->
  <nav class="preview-controls" aria-label="设计稿预览">
    <TRadioGroup variant="default-filled" :value="direction" aria-label="模拟变更方向"
      @change="change">
      <TRadioButton value="unpaid">转未购买</TRadioButton>
      <TRadioButton value="paid">转已购买</TRadioButton>
    </TRadioGroup>
  </nav>
  <PurchaseDialog v-if="opened" :key="direction" :product="product" :position="line(direction === 'unpaid')"
    @close="close(false)" @save="close(true)"/>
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
</style>
