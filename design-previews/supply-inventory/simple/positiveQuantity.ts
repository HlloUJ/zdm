export const positiveQuantity=/^[1-9]\d*$/
export const countedQuantity=/^(0|[1-9]\d*)$/

// Reject the entire edit, including a pasted decimal or negative number.
export function guardQuantity(event:Event,previous:string,pattern=positiveQuantity) {
  const input=event.target
  if (input instanceof HTMLInputElement && input.value && !pattern.test(input.value))
    input.value=previous
}
