import type { Ref } from 'vue';
import { removePriceSpaces } from '@/utils/pricePaste';

type Editor = { value: string; readonly?: boolean; acceptPaste?: (value: string) => boolean };

export function useSheetInput(element: Ref<HTMLElement | undefined>, props: Editor, write: (value: string) => void) {
  let lastGood = '';

  function start() {
    if (props.readonly) return;
    const cell = element.value!;
    lastGood = props.value;
    cell.textContent = props.value;
    window.getSelection()?.selectAllChildren(cell);
  }

  function beforeInput(event: InputEvent) {
    if (event.data && /\s/.test(event.data)) event.preventDefault();
  }

  function input() {
    if (props.readonly) return;
    const cell = element.value!;
    const raw = (cell.textContent ?? '').replace(/,/g, '');
    if (!/^\d{0,9}(?:\.\d{0,2})?$/.test(raw)) {
      cell.textContent = lastGood;
      window.getSelection()?.collapse(cell, cell.childNodes.length);
      return;
    }
    lastGood = raw;
    write(raw === '.' || !raw ? '' : Number(raw).toFixed(2));
  }

  function paste(event: ClipboardEvent) {
    if (props.readonly) return;
    event.preventDefault();
    const text = removePriceSpaces(event.clipboardData?.getData('text/plain') ?? '');
    const cell = element.value!;
    const selection = window.getSelection();
    if (!text || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!cell.contains(range.commonAncestorContainer)) return;

    // A selection can start on the cell itself or inside one of its text nodes.
    const prefix = range.cloneRange();
    prefix.collapse(true);
    prefix.setStart(cell, 0);
    const suffix = range.cloneRange();
    suffix.collapse(false);
    suffix.setEnd(cell, cell.childNodes.length);
    const left = prefix.toString() + text;
    const next = left + suffix.toString();
    if (!/^(?:0|[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})(?:\.\d{1,2})?$/.test(next)) return;
    const raw = next.replace(/,/g, '');
    const value = Number(raw).toFixed(2);
    if (props.acceptPaste && !props.acceptPaste(value)) return;

    lastGood = raw;
    cell.textContent = raw;
    selection.collapse(cell.firstChild!, left.replace(/,/g, '').length);
    write(value);
  }

  return { start, beforeInput, input, paste };
}
