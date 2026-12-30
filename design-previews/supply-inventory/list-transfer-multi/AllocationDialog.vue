<script setup lang="ts">
import { computed, nextTick, provide, ref } from 'vue'
import { AdminConfirmDialog, AdminFormDialog, adminFeedback } from '@/components/foundation'
import type buttons from '@/components/foundation/actions/button-functions.json'
import Product from '../simple/Product.vue'
import { count, type Sku } from '../simple/stock'
import { draftKey, plan, useDraft } from './draft'
import TargetEditor from './TargetEditor.vue'
import BySite from './BySite.vue'
import Review from './Review.vue'

const props=defineProps<{product:Sku;example:boolean;draft?:ReturnType<typeof useDraft>;reviewWidth?:string}>()
const emit=defineEmits<{close:[]}>()
const b=props.draft ?? useDraft(props.product,props.example)
provide(draftKey,b)
const unit=props.product.unit
const reviewDisabled=computed(()=>b.overflow || (import.meta.env.COMPLETE_INVENTORY && b.attempted && !!b.invalid))
// The first button opens the review. Only the second dialog confirms the transfer.
const action={kind:'navigation',action:'review-transfer' as keyof typeof buttons.confirmationNavigation} as const
const element=ref<HTMLElement>()
async function finishTarget(id?:number) {
  b.addingFrom=undefined
  if (!id) return
  await nextTick()
  const row=document.querySelector('.allocation-dialog [data-drop="'+id+'"]')
  row?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({preventScroll:true})
  // Only defer scrolling for the autosizing note. A later focus could steal the next keystroke.
  requestAnimationFrame(()=>{
    if (row?.isConnected) row.scrollIntoView({block:'nearest'})
  })
}
async function revealIssue() {
  await nextTick()
  const issue = element.value?.querySelector<HTMLElement>('[data-invalid], [data-empty]')
  issue?.scrollIntoView({block:'nearest'})
  issue?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({preventScroll:true})
}
function selectOrigin(name:string) {
  b.origin=name
  if (b.issueAt(name) || b.sourceOverflow(b.current)) revealIssue()
}
async function next() {
  if (!b.review()) {
    adminFeedback.warning(b.invalid)
    if (b.drops.length) await revealIssue()
    else element.value?.querySelector<HTMLElement>('[data-add-target]')?.scrollIntoView({block:'nearest'})
  } else if (element.value) element.value.scrollTop=0
}
function finish(){
  if (!b.checking) return
  if (!b.save()) {
    b.checking=false
    adminFeedback.warning('请核对各处的调拨数量')
    return
  }
  emit('close')
  adminFeedback.success('调拨成功，调拨数量 '+b.total)
}
</script>

<template>
  <slot v-if="b.addingFrom" name="target" :finish="finishTarget">
    <TargetEditor @close="finishTarget"/>
  </slot>
  <AdminFormDialog v-else-if="!b.checking" visible header="调拨库存" :data="b"
    width="var(--alloc-width, fit-content)" :dialog-style="{ display:'var(--alloc-display, flex)', flexDirection:'column', maxWidth:'var(--alloc-max-width)', maxHeight:'calc(100dvh - 72px)' }"
    dialog-class-name="split-dialog allocation-dialog" form-layout="custom" confirm-function="submit" :confirmation="action"
    :confirm-btn="{disabled:reviewDisabled}" close-on-overlay-click
    @close="emit('close')" @confirm="next">
    <section class="direct split-receipt alloc" :data-plan="plan">
      <header>
        <Product :p="product" details/>
        <div class="overall"><span>当前总库存</span><div><b>{{count(product)}}</b>{{unit}}</div></div>
      </header>
      <div class="alloc-body" ref="element">
        <BySite @select="selectOrigin"/>
      </div>
      <div class="batch">
        <div class="sums" data-summary aria-live="polite">
          <span>调出地点 <b>{{b.out.length}}</b> 处</span>
          <span>调入地点 <b>{{b.incoming.length}}</b> 处</span>
          <span>已购买 <b>{{b.paid}}</b></span>
          <span>未购买 <b>{{b.total-b.paid}}</b></span>
          <span>合计调拨 <strong>{{b.total}}</strong> {{unit}}</span>
        </div>
      </div>
    </section>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible close-on-overlay-click function="submit" action="调拨" object-type="库存"
    :width="props.reviewWidth ?? 'min(944px,94vw)'" @close="b.checking=false" @cancel="b.checking=false" @confirm="finish">
    <slot name="review"><Review/></slot>
  </AdminConfirmDialog>
</template>
