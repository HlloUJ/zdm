<script setup lang="ts">
import { AdminConfirmDialog, adminFeedback } from '@/components/foundation'
import Product from '../../simple/Product.vue'
import type { Sku } from '../../simple/stock'
import StorageName from '../../list-transfer-multi/StorageName.vue'
import { usePlan } from '../plans'
import { groups, incoming, total, maximum, matrix } from './summary'
import './review.css'

defineProps<{product:Sku; example:boolean}>()
const emit=defineEmits<{ close:[] }>()
const plan=usePlan()
function confirm(){
  emit('close')
  adminFeedback.success('已模拟确认调拨，合计 '+total)
}
</script>

<template>
  <AdminConfirmDialog visible function="submit" action="调拨" object-type="库存" close-on-overlay-click
    :width="'min('+plan.width+'px, 94vw)'" @close="emit('close')" @cancel="emit('close')" @confirm="confirm">
    <section class="direct alloc-review transfer-review" :data-plan="plan.id">
      <div class="alloc-review-summary">
        <Product :p="product" details/>
        <div class="sums">
          <span>调出 <b>{{groups.length}}</b> 处</span>
          <span>调入 <b>{{incoming.length}}</b> 处</span>
          <span>合计调拨 <strong>{{total}}</strong></span>
        </div>
      </div>
      <div :key="plan.id" class="alloc-review-scroll" role="region" aria-label="调拨明细" tabindex="0">
        <div v-if="plan.id==='01'" class="shipment-list">
          <div class="shipment-head" aria-hidden="true"><span>调出地点</span><span>调入地点及数量</span></div>
          <section v-for="g in groups" :key="g.storage.site" :data-source="g.storage.site">
            <div class="shipment-origin">
              <StorageName :storage="g.storage"/>
              <span>调出 <b data-out>{{g.total}}</b></span>
            </div>
            <div class="shipment-grid">
              <div v-for="r in g.receivers" :key="r.storage.site" :data-in="r.storage.site">
                <StorageName :storage="r.storage"/><b data-amount>{{r.amount}}</b>
              </div>
            </div>
          </section>
        </div>

        <table v-else-if="plan.id==='02'" class="flow-matrix" aria-label="各调出地点向各调入地点分配的数量">
          <colgroup><col><col v-for="d in incoming" :key="d.storage.site"><col></colgroup>
          <thead>
            <tr>
              <th rowspan="2" scope="col">调出地点</th>
              <th :colspan="incoming.length" scope="colgroup">调入地点</th>
              <th rowspan="2" scope="col">调出合计</th>
            </tr>
            <tr>
              <th v-for="d in incoming" :key="d.storage.site" scope="col"><StorageName :storage="d.storage"/></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="g in matrix" :key="g.storage.site" :data-source="g.storage.site">
              <th scope="row"><StorageName :storage="g.storage"/></th>
              <td v-for="(amount,i) in g.cells" :key="incoming[i].storage.site"
                :data-in="amount?incoming[i].storage.site:undefined">
                <b v-if="amount" data-amount>{{amount}}</b>
                <span v-else class="matrix-empty" aria-label="无调拨">—</span>
              </td>
              <td><b data-out>{{g.total}}</b></td>
            </tr>
          </tbody>
          <tfoot><tr><th scope="row">调入合计</th>
            <td v-for="d in incoming" :key="d.storage.site" data-received>{{d.amount}}</td><td>{{total}}</td>
          </tr></tfoot>
        </table>

        <div v-else-if="plan.id==='03'" class="by-warehouse">
          <section v-for="g in groups" :key="g.storage.site" :data-source="g.storage.site">
            <div class="warehouse-title">
              <div><span>调出地点</span><span>调出数量</span></div>
              <div><StorageName :storage="g.storage"/><b data-out>{{g.total}}</b></div>
            </div>
            <div class="warehouse-caption"><span>调入地点</span><span>数量</span></div>
            <div v-for="r in g.receivers" :key="r.storage.site" :data-in="r.storage.site">
              <StorageName :storage="r.storage"/><b data-amount>{{r.amount}}</b>
            </div>
          </section>
        </div>

        <div v-else-if="plan.id==='04'" class="distribution-bars">
          <section v-for="g in groups" :key="g.storage.site" :data-source="g.storage.site">
            <div class="bar-origin">
              <span>调出地点</span><StorageName :storage="g.storage"/>
              <span class="bar-total">调出 <b data-out>{{g.total}}</b></span>
            </div>
            <div class="bar-track" :style="{'--quantity':maximum}" aria-label="调入地点及数量">
              <div v-for="r in g.receivers" :key="r.storage.site" :data-in="r.storage.site"
                :style="{'--amount':r.amount}">
                <StorageName :storage="r.storage"/><span>调入 <b data-amount>{{r.amount}}</b></span>
              </div>
            </div>
          </section>
        </div>

        <table v-else class="alloc-table grouped-routes" aria-label="按调出地点汇总">
          <colgroup><col><col><col><col></colgroup>
          <thead><tr>
            <th scope="col">调出地点</th><th class="num" scope="col">调出数量</th>
            <th scope="col">调入地点</th><th class="num" scope="col">调入数量</th>
          </tr></thead>
          <tbody v-for="g in groups" :key="g.storage.site" :data-source="g.storage.site">
            <tr v-for="(r,i) in g.receivers" :key="r.storage.site" :data-in="r.storage.site">
              <th v-if="!i" :rowspan="g.receivers.length" scope="rowgroup"><StorageName :storage="g.storage"/></th>
              <td v-if="!i" class="num" :rowspan="g.receivers.length"><b data-out>{{g.total}}</b></td>
              <td><StorageName :storage="r.storage"/></td>
              <td class="num"><b data-amount>{{r.amount}}</b></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </AdminConfirmDialog>
</template>
