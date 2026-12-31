<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { DeleteIcon, EditIcon } from 'tdesign-icons-vue-next'

const props = defineProps<{ name: string; text: string }>()
defineEmits<{ edit: []; remove: [] }>()
const line = ref<HTMLElement>()
const measure = ref<HTMLElement>()
const actions = ref<HTMLElement>()
const lineWidth = ref(0)
const preview = ref('')
const below = { modifiers: [{ name: 'flip', enabled: false }] }
const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }) : undefined

// The probe includes the same inset and prefix as the visible note.
function fit() {
  if (!line.value || !measure.value || !actions.value) return
  const probe = measure.value
  lineWidth.value = Math.floor(line.value.getBoundingClientRect().width)
  const width = lineWidth.value - actions.value.offsetWidth
  function fits(value: string) {
    probe.textContent = value
    return probe.getBoundingClientRect().width <= width
  }
  const text = '备注：' + props.text.trim().replace(/\s*[\n\r]+\s*/g, ' ')
  if (fits(text)) {
    preview.value = text
  } else {
    const chars = segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text)
    let lo = 0, hi = chars.length
    const prefix = (n: number) => chars.slice(0, n).join('').trimEnd() + '...'
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (fits(prefix(mid))) lo = mid
      else hi = mid
    }
    preview.value = prefix(lo)
  }
  probe.textContent = ''
}
const observer = new ResizeObserver(fit)
onMounted(() => {
  observer.observe(line.value!)
  observer.observe(actions.value!)
  fit()
  document.fonts?.ready.then(fit)
})
watch(() => props.text, fit, { flush: 'post' })
onBeforeUnmount(() => observer.disconnect())
</script>
<template>
  <div ref="line" class="site-note">
    <span ref="measure" aria-hidden="true" class="note-probe"></span>
    <div class="note-strip">
      <t-tooltip placement="bottom-left" :popper-options="below" :delay="120" :destroy-on-close="true"
        :overlay-inner-style="{width:'max-content',maxWidth:lineWidth+'px',boxSizing:'border-box',pointerEvents:'none'}">
        <span class="note-preview" data-note-preview :aria-label="'备注：'+text">{{preview}}</span>
        <template #content><span class="full-note" data-note-full>{{text}}</span></template>
      </t-tooltip>
      <span ref="actions" class="note-tools">
        <button type="button" data-toggle-note
          :aria-label="'编辑'+name+'的备注'" title="编辑备注" @click="$emit('edit')">
          <EditIcon size="1em"/>
        </button>
        <button type="button" data-delete-note
          :aria-label="'删除'+name+'的备注'" title="删除备注" @click="$emit('remove')">
          <DeleteIcon size="1em"/>
        </button>
      </span>
    </div>
  </div>
</template>
<style scoped>
.site-note {
  grid-area:memo;
  display:flex;
  align-items:center;
  margin-top:2px;
  position:relative;
  min-width:0;
  font:var(--td-font-body-small);
  color:var(--td-text-color-secondary);
}
.note-strip {
  display:flex;
  align-self:stretch;
  align-items:center;
  min-width:0;
}
.note-preview,.note-probe {white-space:pre;font:inherit;padding-inline-start:0.5em}
.note-probe {position:absolute;visibility:hidden;width:max-content;pointer-events:none}
.note-preview {min-width:0;overflow:hidden;color:var(--td-text-color-primary);cursor:default}
/* Match the inline spacing in CopyIconButton at the secondary font size. */
.note-tools {flex:none;display:flex;align-self:stretch;padding-inline-end:0.5em}
.note-tools button {
  display:inline-flex;
  align-items:center;
  font:inherit;
  color:inherit;
  margin-inline-start:0.25em;
  padding:0;
  border:0;
  background:none;
  cursor:pointer;
}
.note-tools button:focus-visible {outline:1px solid var(--td-brand-color);outline-offset:1px}
.note-tools [data-toggle-note]:hover {color:var(--td-brand-color)}
.note-tools [data-delete-note]:hover {color:var(--td-error-color)}
.full-note {
  display:block;
  font:var(--td-font-body-small);
  white-space:pre-wrap;
  overflow-wrap:anywhere;
}
</style>
