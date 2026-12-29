<script setup lang="ts">
import { computed, nextTick, provide, ref } from 'vue'
import { Textarea as TTextarea } from 'tdesign-vue-next'
import { AdminConfirmDialog, AdminFormDialog, adminFeedback } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { rejectFormSubmission } from '@/utils/submitValidation'
import Product from '../simple/Product.vue'
import { count, type Sku } from '../simple/stock'
import { draftKey, plan, useDraft } from './draft'
import TargetEditor from './TargetEditor.vue'
import BySite from './BySite.vue'
import Review from './Review.vue'

const props=defineProps<{product:Sku;example:boolean}>()
const emit=defineEmits<{close:[]}>()
const b=useDraft(props.product,props.example)
provide(draftKey,b)
const form=ref<InstanceType<typeof AdminFormDialog>>()
const unit=props.product.unit
const action=operationConfirmation('调拨')
const element=ref<HTMLElement>()
const prompt=computed(()=>b.attempted || b.overflow ? b.invalid : '')
async function next() {
  if (!b.review()) {
    rejectFormSubmission(form.value)
    await nextTick()
    const issue = element.value?.querySelector<HTMLElement>('[data-invalid], [data-empty]') ??
      element.value?.querySelector<HTMLElement>('[data-add-target]')
    issue?.scrollIntoView({ block:'nearest' })
    issue?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({preventScroll:true})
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
  <TargetEditor v-if="b.editing"/>
  <AdminConfirmDialog v-else-if="b.removing" visible close-on-overlay-click function="remove" action="移除"
    object-type="调入地点" width="min(476px,94vw)" @close="b.removing=undefined"
    @cancel="b.removing=undefined" @confirm="b.remove(b.removing)">
    <div data-delete>{{b.removing.from}} → {{b.name(b.removing)}} 的 {{b.atTarget(b.removing)}} {{unit}}调拨数量将一并清除。</div>
  </AdminConfirmDialog>
  <AdminFormDialog v-else-if="!b.checking" visible header="调拨库存" ref="form" :data="b"
    width="min(1104px, 94vw)" :dialog-style="{ display:'flex', flexDirection:'column', maxHeight:'calc(100dvh - 48px)' }"
    dialog-class-name="split-dialog allocation-dialog" form-layout="custom" confirm-function="submit" :confirmation="action"
    :confirm-btn="{disabled:b.overflow}" close-on-overlay-click
    @close="emit('close')" @confirm="next">
    <section class="direct split-receipt alloc" :data-plan="plan">
      <header>
        <Product :p="product" details/>
        <div class="overall"><span>当前总库存</span><div><b>{{count(product)}}</b>{{unit}}</div></div>
      </header>
      <div class="alloc-body" ref="element">
        <BySite/>
        <label class="alloc-note"><span>备注</span>
          <TTextarea v-model="b.note" :maxlength="200" :autosize="{minRows:1,maxRows:4}"
            aria-label="调拨备注" placeholder="请输入备注"/>
        </label>
      </div>
      <div class="batch">
        <span v-if="prompt" class="alloc-error" role="alert">{{prompt}}</span>
        <div class="sums" data-summary aria-live="polite">
          <span>调出地点 <b>{{b.out.length}}</b> 处</span>
          <span>调入地点 <b>{{b.incoming.length}}</b> 处</span>
          <span>已购买 <b>{{b.overflow?'—':b.paid}}</b></span>
          <span>未购买 <b>{{b.overflow?'—':b.total-b.paid}}</b></span>
          <span>合计调拨 <strong>{{b.overflow?'—':b.total}}</strong> {{unit}}</span>
        </div>
      </div>
    </section>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible close-on-overlay-click function="submit" action="调拨" object-type="库存"
    width="min(778px,94vw)" @close="b.checking=false" @cancel="b.checking=false" @confirm="finish">
    <Review/>
  </AdminConfirmDialog>
</template>
