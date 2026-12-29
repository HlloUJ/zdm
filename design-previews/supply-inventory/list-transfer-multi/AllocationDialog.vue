<script setup lang="ts">
import { computed, nextTick, provide, ref } from 'vue'
import { Steps as TSteps, StepItem as TStepItem, Textarea as TTextarea } from 'tdesign-vue-next'
import { CheckCircleFilledIcon } from 'tdesign-icons-vue-next'
import { AdminConfirmDialog, AdminFormDialog, adminFeedback } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { rejectFormSubmission } from '@/utils/submitValidation'
import Product from '../simple/Product.vue'
import { count, type Sku } from '../simple/stock'
import { draftKey, plan, useDraft, routes, wizard } from './draft'
import TargetEditor from './TargetEditor.vue'
import Grid from './Grid.vue'
import BySite from './BySite.vue'
import Routes from './Routes.vue'
import Distribution from './Distribution.vue'
import Review from './Review.vue'

const props=defineProps<{product:Sku;example:boolean}>()
const emit=defineEmits<{close:[]}>()
const b=useDraft(props.product,props.example)
provide(draftKey,b)
const form=ref<InstanceType<typeof AdminFormDialog>>()
const unit=props.product.unit
const width=plan==='06'?1056:plan==='07'?1096:plan==='08'?1104:routes?1120:1072
const action=operationConfirmation('调拨')
const element=ref<HTMLElement>()
const origins=computed(()=>b.start?b.plannedSites.length:b.out.length)
const summary=computed(()=>b.start?b.planned:b.total)
const prompt=computed(()=>b.attempted || b.overflow ? b.invalid : '')
async function next() {
  if (!b.review()) {
    rejectFormSubmission(form.value)
    await nextTick()
    element.value?.querySelector<HTMLElement>('[data-invalid], [data-add-target], [data-add-route]')?.scrollIntoView({ block:'nearest' })
  } else if (element.value) element.value.scrollTop=0
}
function back() {
  b.step=0
  b.attempted=false
  if (element.value) element.value.scrollTop=0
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
  <AdminConfirmDialog v-else-if="b.switching" visible close-on-overlay-click function="submit" action="更换"
    object-type="调出地点" width="min(480px,94vw)" @close="b.switching=undefined" @cancel="b.switching=undefined"
    @confirm="b.updateFrom(b.switching.drop,b.switching.from)">
    <div data-switch>更换为{{b.switching.from}}后，需要重新填写这条路线的调拨数量。</div>
  </AdminConfirmDialog>
  <AdminConfirmDialog v-else-if="b.removing" visible close-on-overlay-click function="remove" action="移除"
    :object-type="routes?'调拨路线':'调入地点'" width="min(476px,94vw)" @close="b.removing=undefined"
    @cancel="b.removing=undefined" @confirm="b.remove(b.removing)">
    <div data-delete>{{routes?b.removing.from+' → ':''}}{{b.name(b.removing)}} 的 {{b.atTarget(b.removing)}} {{unit}}调拨数量将一并清除。</div>
  </AdminConfirmDialog>
  <AdminFormDialog v-else-if="!b.checking" visible header="调拨库存" ref="form" :data="b"
    :width="'min('+width+'px, 94vw)'" :dialog-style="{ display:'flex', flexDirection:'column', maxHeight:'calc(100dvh - 48px)' }"
    dialog-class-name="split-dialog allocation-dialog" form-layout="custom" confirm-function="submit" :confirmation="action"
    :confirm-btn="{disabled:b.overflow}" :footer="b.start?false:undefined" close-on-overlay-click
    @close="emit('close')" @confirm="next">
    <section class="direct split-receipt alloc" :data-plan="plan">
      <header>
        <Product :p="product" details/>
        <div class="overall"><span>当前总库存</span><div><b>{{count(product)}}</b>{{unit}}</div></div>
      </header>
      <div class="alloc-steps" v-if="wizard">
        <TSteps :current="b.step" theme="dot">
          <TStepItem title="确定调出数量"/><TStepItem title="分配到调入地点"/>
        </TSteps>
        <t-link v-if="!b.start" theme="primary" hover="color" href="#" @click.prevent="back">上一步</t-link>
      </div>
      <div class="alloc-body" ref="element">
        <BySite v-if="plan==='06'||plan==='08'"/>
        <Grid v-else-if="plan==='07'||b.start"/>
        <Routes v-else-if="routes"/>
        <Distribution v-else/>
        <label v-if="!b.start" class="alloc-note"><span>备注</span>
          <TTextarea v-model="b.note" :maxlength="200" :autosize="{minRows:1,maxRows:4}"
            aria-label="调拨备注" placeholder="请输入备注"/>
        </label>
      </div>
      <div class="batch">
        <span v-if="prompt" class="alloc-error" role="alert">{{prompt}}</span>
        <span v-else-if="wizard&&!b.start" class="alloc-status">
          <template v-if="b.balance">待分配 {{b.balance}} {{unit}}</template>
          <template v-else><CheckCircleFilledIcon/>已全部分配</template>
        </span>
        <div class="sums" data-summary aria-live="polite">
          <span>调出地点 <b>{{origins}}</b> 处</span>
          <template v-if="!b.start">
            <span>调入地点 <b>{{b.incoming.length}}</b> 处</span>
            <span>已购买 <b>{{b.overflow?'—':b.paid}}</b></span>
            <span>未购买 <b>{{b.overflow?'—':b.total-b.paid}}</b></span>
          </template>
          <span>{{b.start?'计划调出':'合计调拨'}} <strong>{{b.overflow?'—':summary}}</strong> {{unit}}</span>
        </div>
      </div>
      <div class="alloc-next" v-if="b.start">
        <t-button :theme="buttonTheme('cancel')" @click="emit('close')">取消</t-button>
        <t-button :theme="buttonTheme('next')" :disabled="b.overflow" @click="next">下一步</t-button>
      </div>
    </section>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible close-on-overlay-click function="submit" action="调拨" object-type="库存"
    width="min(778px,94vw)" @close="b.checking=false" @cancel="b.checking=false" @confirm="finish">
    <Review/>
  </AdminConfirmDialog>
</template>
