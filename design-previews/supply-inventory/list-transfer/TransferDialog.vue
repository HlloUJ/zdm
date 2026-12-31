<script setup lang="ts">
import { computed, nextTick, provide, ref } from 'vue'
import { Steps as TSteps, StepItem as TStepItem, Textarea as TTextarea } from 'tdesign-vue-next'
import { ArrowRightIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { AdminConfirmDialog, AdminFormDialog, adminFeedback } from '@/components/foundation'
import { operationConfirmation } from '@/components/foundation/actions/confirmation'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { rejectFormSubmission } from '@/utils/submitValidation'
import Product from '../simple/Product.vue'
import SiteComposition from '../simple/SiteComposition.vue'
import { count, type Sku } from '../simple/stock'
import { amount, batchKey, plan, subtotal, useTransferDraft } from './draft'
import Destination from './Destination.vue'
import Sources from './Sources.vue'

const props = defineProps<{ product: Sku; example: boolean }>()
const emit = defineEmits<{ close: [] }>()
const b = useTransferDraft(props.product, props.example)
provide(batchKey, b)
const form = ref<InstanceType<typeof AdminFormDialog>>()
const unit = props.product.unit
const wizard = plan === '05'
const start = computed(() => wizard && b.step === 0)
const width = plan === '02' ? 1080 : plan === '04' ? 1088 : wizard ? 938 : 1016
const planAction = operationConfirmation('调拨')
const panelRef = (node: unknown) => { b.panel = node as HTMLElement | undefined }
function next() {
  if (!b.review()) rejectFormSubmission(form.value)
}
function back() {
  b.attempted = false
  b.step = 0
  if (b.panel) b.panel.scrollTop = 0
}
async function complete() {
  if (!b.checking) return
  const quantity = b.total
  if (!b.save()) {
    b.checking = false
    await nextTick()
    rejectFormSubmission(form.value)
    return
  }
  emit('close')
  adminFeedback.success('调拨成功，调拨数量 ' + quantity)
}
</script>

<template>
  <AdminFormDialog v-if="!b.checking" visible header="调拨库存" ref="form" :data="b.draft"
    :width="'min(' + width + 'px, 94vw)'" :dialog-style="{ display:'flex', flexDirection:'column', maxHeight:'calc(100dvh - 48px)' }"
    dialog-class-name="split-dialog list-transfer-dialog" form-layout="custom"
    confirm-function="submit" :confirmation="planAction" :confirm-btn="{ disabled:b.excess }"
    :footer="start ? false : undefined" close-on-overlay-click @close="emit('close')" @confirm="next">
    <section class="direct split-receipt move" :data-plan="plan">
      <header>
        <Product :p="product" details/>
        <div class="overall"><span>当前总库存</span><div><b>{{ count(product) }}</b>{{ unit }}</div></div>
      </header>
      <div v-if="wizard" class="move-steps">
        <TSteps :current="b.step" layout="horizontal" theme="dot">
          <TStepItem title="填写调出数量"/><TStepItem title="选择调入地点"/>
        </TSteps>
        <t-link v-if="b.step" :theme="buttonTheme('edit')" hover="color" href="#" @click.prevent="back">上一步</t-link>
      </div>
      <div class="move-body" :ref="panelRef">
        <Destination v-if="plan === '01' || plan === '03'" class="move-above"/>
        <template v-if="plan === '04'">
          <div class="move-columns">
            <Sources/>
            <div class="move-right">
              <Destination vertical/>
              <label class="move-note"><span>备注</span>
                <TTextarea v-model="b.draft.note" :maxlength="200" :autosize="{minRows: 2, maxRows: 4}"
                  aria-label="调拨备注" placeholder="请输入备注"/>
              </label>
            </div>
          </div>
        </template>
        <template v-else>
          <Sources v-if="!wizard || !b.step"/>
          <template v-else>
            <div class="move-routes">
              <div class="move-heading"><h3>调出明细</h3><span class="detail-secondary">{{ b.used.length }} 处</span></div>
              <div v-for="s in b.used" class="move-route" :key="s.id">
                <div class="move-location">{{ s.name }}</div>
                <div class="move-lines">
                  <span v-for="row in s.lines.filter(amount)" :key="row.key">
                    <SiteComposition :position="row"/>{{ amount(row) }} {{ unit }}
                  </span>
                </div>
                <b>-{{ subtotal(s) }} {{ unit }}</b>
              </div>
            </div>
          </template>
          <Destination v-if="plan === '02' || (wizard && b.step)" class="move-below"/>
          <label v-if="!start" class="move-note"><span>备注</span>
            <TTextarea v-model="b.draft.note" :maxlength="200" :autosize="{minRows: 1, maxRows: 4}"
              aria-label="调拨备注" placeholder="请输入备注"/>
          </label>
        </template>
      </div>
      <div class="batch">
        <span v-if="b.sourceMessage" class="move-alert" role="alert">{{ b.sourceMessage }}</span>
        <span v-else-if="b.excess" class="detail-secondary">超限数量未计入合计</span>
        <div class="sums" data-summary aria-live="polite">
          <span>调出地点 <b>{{ b.used.length }}</b> 处</span>
          <span>已购买 <b>{{ b.paid }}</b></span>
          <span>未购买 <b>{{ b.total - b.paid }}</b></span>
          <span>合计调拨 <strong>{{ b.total }}</strong> {{ unit }}</span>
        </div>
      </div>
      <div v-if="start" class="move-next">
        <t-button :theme="buttonTheme('cancel')" @click="emit('close')">取消</t-button>
        <t-button :theme="buttonTheme('next')" :disabled="b.excess" @click="next">下一步</t-button>
      </div>
    </section>
  </AdminFormDialog>
  <AdminConfirmDialog v-else visible close-on-overlay-click function="submit" action="调拨" object-type="库存"
    width="min(680px,94vw)" @close="b.checking=false" @cancel="b.checking=false" @confirm="complete">
    <section class="direct move-review" data-batch-review>
      <Product :p="product" details/>
      <div class="move-confirm-dest">
        <div>
          <div class="detail-secondary">调入地点</div>
          <strong>{{ b.target }}</strong>
          <div class="site-address"><LocationIcon/><span>{{ b.destination?.address }}</span></div>
        </div>
        <div class="overall">
          <span>调入前后库存</span>
          <div><b>{{ b.targetStock }}</b><ArrowRightIcon/><b data-after>{{ b.targetStock + b.total }}</b>{{ unit }}</div>
        </div>
      </div>
      <div class="move-confirm-rows">
        <div class="move-confirm-grid detail-secondary"><span>调出地点</span><span>调出库存</span><span>调拨数量</span></div>
        <div v-for="s in b.used" class="move-confirm-grid" :key="s.id" :data-check-site="s.name">
          <div>{{ s.name }}<div class="detail-secondary">{{ s.address }}</div></div>
          <div class="move-confirm-lines">
            <div v-for="row in s.lines.filter(amount)" :key="row.key">
              <SiteComposition :position="row"/><b>{{ amount(row) }} {{ unit }}</b>
            </div>
          </div>
        </div>
      </div>
      <div v-if="b.draft.note.trim()" class="move-check-note"><span class="detail-secondary">备注</span>{{ b.draft.note.trim() }}</div>
      <div class="batch"><div class="sums">
        <span>调出地点 <b>{{ b.used.length }}</b> 处</span>
        <span>合计调拨 <strong>{{ b.total }}</strong> {{ unit }}</span>
      </div></div>
    </section>
  </AdminConfirmDialog>
</template>
