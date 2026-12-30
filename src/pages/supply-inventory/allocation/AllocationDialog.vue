<script setup lang="ts">
import { computed, inject, nextTick, provide, ref } from 'vue'
import { AdminConfirmDialog, AdminFormDialog, adminFeedback } from '@/components/foundation'
import { directoryKey } from '../locations'
import Product from '../Product.vue'
import { count, inventoryKey, type Sku } from '../stock'
import { draftKey, useDraft } from './draft'
import Picker from '../picker/Picker.vue'
import type { Destination } from '../receive'
import BySite from './BySite.vue'
import IncomingReview from './IncomingReview.vue'
import './allocation.css'

const props=defineProps<{product:Sku}>()
provide(directoryKey, props.product.directory)
const emit=defineEmits<{close:[]}>()
const {saving,save}=inject(inventoryKey)!
const b=useDraft(props.product)
provide(draftKey,b)
const unit=props.product.unit
const reviewDisabled=computed(()=>b.overflow || (b.attempted && !!b.invalid))
// The first button opens the review. Only the second dialog confirms the transfer.
const action={kind:'navigation',action:'review-transfer'} as const
const element=ref<HTMLElement>()
async function finishTarget(destinations:Destination[]) {
  const id=b.destination(destinations)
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
function back() {
  if (!saving.value) b.checking=false
}
async function finish(){
  if (saving.value || !b.checking) return
  const entries=b.transferLines()
  if (!entries.length || !await save(props.product,'调拨',entries)) back()
}
</script>

<template>
  <Picker v-if="b.addingFrom" :directory="product.directory" :excluded="b.excluded"
    @add="finishTarget" @close="b.addingFrom=undefined"/>
  <AdminFormDialog v-else-if="!b.checking" visible header="调拨库存" :data="b"
    width="var(--alloc-width, fit-content)" :dialog-style="{ display:'var(--alloc-display, flex)', flexDirection:'column', maxWidth:'var(--alloc-max-width)', maxHeight:'calc(100dvh - 72px)' }"
    dialog-class-name="split-dialog allocation-dialog" form-layout="custom" confirm-function="submit" :confirmation="action"
    :confirm-btn="{disabled:reviewDisabled}" close-on-overlay-click
    @close="emit('close')" @confirm="next">
    <section class="direct split-receipt alloc">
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
          <span>调入地点 <b>{{b.incoming}}</b> 处</span>
          <span>已购买 <b>{{b.paid}}</b></span>
          <span>未购买 <b>{{b.total-b.paid}}</b></span>
          <span>合计调拨 <strong>{{b.total}}</strong> {{unit}}</span>
        </div>
      </div>
    </section>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible close-on-overlay-click function="submit" action="调拨" object-type="库存"
    width="min(864px,94vw)" :loading="saving" @close="back" @cancel="back" @confirm="finish">
    <IncomingReview/>
  </AdminConfirmDialog>
</template>
