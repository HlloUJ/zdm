<script setup lang="ts">
import Product from './Product.vue'
import Effect from './Effect.vue'
import type {Sku} from './model'
defineProps<{p:Sku}>()
defineEmits(['close'])
</script>
<template>
  <t-dialog :visible="true" header="变动记录" placement="center" width="min(568px,94vw)" dialog-class-name="stock-history"
    :confirm-btn="null" cancel-btn="关闭" @close="$emit('close')">
    <Product :p="p" details/>
    <div class="history-list" v-if="p.history.length">
      <article class="record" v-for="(c,i) in p.history" :key="p.history.length-i">
        <div class="history-row"><strong>{{c.action}} {{c.amount}} {{p.unit}}</strong><span>{{c.by}} · {{c.time}}</span></div>
        <div class="history-place">{{c.warehouse}} · {{c.owner}}<template v-if="c.nextOwner"> 转给 {{c.nextOwner}}</template></div>
        <Effect :change="c" :unit="p.unit"/>
        <div v-if="c.note" class="history-note">{{c.note}}</div>
      </article>
    </div>
    <t-empty v-else description="本次体验还没有变动记录"/>
  </t-dialog>
</template>
