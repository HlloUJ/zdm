<script setup lang="ts">
import { adminFeedback } from '@/components/foundation'
import { CopyIcon } from 'tdesign-icons-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'

const props = defineProps<{ value: string; label: string; text?: string }>()
async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    adminFeedback.success('复制成功')
  } catch {
    adminFeedback.error('复制失败，请手动复制')
  }
}
</script>

<template>
  <t-button :aria-label="label" :title="label" :theme="buttonTheme(text ? 'view' : 'reset')"
    variant="text" size="small" :shape="text ? 'rectangle' : 'square'" @click.stop="copy">
    <template #icon><CopyIcon /></template>{{text}}
  </t-button>
</template>
