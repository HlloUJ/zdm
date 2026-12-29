import { ref } from 'vue'

// The comparison toolbar lives outside the standalone mock. Switching layouts
// should not reload its iframe or replace the in-progress allocation.
function resolveLayout(value: unknown) {
  return value === 'stack' || value === 'table' ? value : 'pair'
}

export const destinationLayout = ref(resolveLayout(new URLSearchParams(location.search).get('layout')))
if (window.parent !== window) {
  window.addEventListener('message', event => {
    if (event.source === window.parent && event.data?.type === 'preview-transfer-layout') {
      destinationLayout.value = resolveLayout(event.data.layout)
    }
  })
}
