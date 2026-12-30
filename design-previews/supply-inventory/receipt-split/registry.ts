import type { Component, InjectionKey } from 'vue'
import type { Destination } from '../simple/receive'

// The complete preview supplies the shared location picker. Earlier drafts keep their own form.
export const receiptPickerKey: InjectionKey<Component> = Symbol('receipt-site-picker')
export type ReceiptPickerScope = { conflict(target: Destination): string }
