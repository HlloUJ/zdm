export const positiveQuantity=/^[1-9]\d*$/
export const countedQuantity=/^(0|[1-9]\d*)$/

// Reject the entire edit, including a pasted decimal or negative number.
export function guardQuantity(event:Event,previous:string,pattern=positiveQuantity) {
  const input=event.target
  if (input instanceof HTMLInputElement && input.value && !pattern.test(input.value))
    input.value=previous
}

// Check the original clipboard text before a single-line input can strip newlines.
export function guardPositivePaste(event: ClipboardEvent) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !event.clipboardData) return
  const text = event.clipboardData.getData('text/plain')
  const next = input.value.slice(0, input.selectionStart ?? 0) + text
    + input.value.slice(input.selectionEnd ?? input.value.length)
  if (!positiveQuantity.test(next)) event.preventDefault()
}
