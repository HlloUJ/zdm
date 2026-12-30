<script setup lang="ts">
import { adminFeedback } from '@/components/foundation'
import CopyIconButton from '@/components/CopyIconButton.vue'

const props = defineProps<{ value: string; label: string }>()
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
  <CopyIconButton :aria-label="label+' '+value" :title="label" @click.stop="copy"/>
</template>
