<script setup lang="ts">
import { computed, nextTick, ref, watchEffect } from 'vue'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import { guardQuantity } from '../simple/positiveQuantity'
import { purchaseLabel } from '../simple/distribution'
import { lineError, plan, useBatch, type Line, type Source } from './draft'

const props = defineProps<{ row: Line; site: Source; labeled?: boolean; provider?: boolean }>()
const b = useBatch()
const disabled = computed(() => !props.row.limit || b.blocked(props.site))
const error = computed(() => lineError(props.row))
const label = computed(() => plan === '01' && props.site.lines.length === 1 ? '调拨数量' : purchaseLabel(props.row.stockType) + '调拨')
const showProvider = computed(() => props.row.provider && (plan !== '01' ||
  props.site.lines.filter(line => line.stockType === props.row.stockType).length > 1))
const field = ref<{ inputRef?: HTMLInputElement }>()
const version = ref(0)
const id = computed(() => 'move-' + props.row.key)
watchEffect(() => {
  const input = field.value?.inputRef
  if (!input) return
  input.id = id.value
  input.inputMode = 'numeric'
  input.setAttribute('aria-label', [props.site.name, label.value, props.row.provider, '调拨数量'].filter(Boolean).join(' · '))
  input.setAttribute('aria-describedby', id.value + '-limit' + (error.value ? ' ' + id.value + '-error' : ''))
  input.setAttribute('aria-invalid', String(!!error.value))
}, { flush: 'post' })
// Same sequencing as list issue: the component consumes a composing digit before the totals change.
async function sync(event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || disabled.value) return
  if (props.row.quantity !== input.value) props.row.quantity = input.value
  if (!error.value) return
  await nextTick()
  if (input === document.activeElement) document.getElementById(id.value + '-error')?.scrollIntoView({ block: 'nearest' })
}
async function clear() {
  props.row.quantity = ''
  version.value++
  await nextTick()
  field.value?.inputRef?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="move-quantity" :data-quantity="row.key" :data-problem="error || undefined">
    <label v-if="labeled || (provider && row.provider)" :for="id" class="move-line-label">
      <template v-if="labeled">{{ label }}</template>
      <span v-if="showProvider" class="detail-secondary">{{ labeled ? ' · ' : '' }}{{ row.provider }}</span>
    </label>
    <div @input.capture="guardQuantity($event, row.quantity)" @compositionend.capture="guardQuantity($event, row.quantity)"
      @input="sync">
      <t-input v-model="row.quantity" :key="version" ref="field" :disabled="disabled" clearable
        :name="id" :status="error ? 'error' : undefined" @clear="clear"
        :placeholder="disabled ? '不可调拨' : controlPlaceholder('调拨数量')">
        <template #suffix><span :id="id + '-limit'" class="detail-secondary move-max">/{{ row.limit }}（可调拨数）</span></template>
      </t-input>
    </div>
    <div v-if="error" :id="id + '-error'" class="error" role="alert">{{ error }}</div>
  </div>
</template>
