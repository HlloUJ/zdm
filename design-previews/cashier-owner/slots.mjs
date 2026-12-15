// Add display slots to the in-memory Vue templates only. Never write to the cashier source.
export function previewSlots() {
  return {
    name: 'cashier-owner-preview',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('/src/pages/order/sales/cashier/')) return;
      const insert = (anchor, value) => {
        if (code.split(anchor).length !== 2) throw Error('预览插槽位置已变化 ' + anchor);
        code = code.replace(anchor, value);
      };
      if (!id.endsWith('/OrderReceipt.vue')) return;
      const list = '<div class="order-receipt__list"';
      const note = '<div v-if="note.trim() || $slots.beforeNote"';
      insert(list, '<slot name="top" />' + list);
      insert(note, '<slot name="meta" />' + note);
      return code;
    },
  };
}
