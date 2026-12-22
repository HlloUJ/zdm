<script setup lang="ts">
import {products,type RecordRow} from './sample'
import {Icon} from 'tdesign-icons-vue-next'
defineProps<{rows:RecordRow[],line?:number}>()
defineEmits<{locate:[row:RecordRow],open:[row:RecordRow]}>()
</script>
<template>
<div class="ledger">
  <div v-for="r of rows" :key="r.id" class="event">
    <div><strong>{{r.tab}}</strong>　<span>{{r.time}}</span></div>
    <div><span :class="r.tone">{{r.state}}</span><div class="small">{{r.id}}</div></div>
    <div>{{r.info}}<div v-if="!line" class="rel">{{products.filter(p=>r.items[p.id]).map(p=>p.name+' × '+r.items[p.id]).join('　')}}</div>
      <div v-else class="rel">本次涉及 {{r.items[line]}} 件</div>
    </div>
    <div class="row end">
      <t-button v-if="!line && Object.keys(r.items).length" size="small" theme="primary" variant="text" @click="$emit('locate',r)">定位商品</t-button>
      <t-button size="small" theme="primary" variant="text" @click="$emit('open',r)">查看详情<Icon name="chevron-right"/></t-button>
    </div>
  </div>
</div>
</template>
