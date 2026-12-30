import { ref } from 'vue'

// The comparison toolbar lives outside the standalone mock. Switching layouts
// should not reload its iframe or replace the in-progress allocation.
function resolveLayout(value: unknown) {
  return value === 'stack' || value === 'table' ? value : 'pair'
}

const complete = import.meta.env.COMPLETE_INVENTORY
export const destinationLayout = ref(complete ? 'stack' : resolveLayout(new URLSearchParams(location.search).get('layout')))
if (!complete && window.parent !== window) {
  window.addEventListener('message', event => {
    if (event.source === window.parent && event.data?.type === 'preview-transfer-layout') {
      destinationLayout.value = resolveLayout(event.data.layout)
    }
  })
}
