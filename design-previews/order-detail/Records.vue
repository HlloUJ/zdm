<script setup lang="ts">
import {ref} from 'vue'
import {Icon} from 'tdesign-icons-vue-next'
import {events,modules} from './model'
defineProps<{kind:number,compact?:boolean}>()
const opened = ref<string[]>([])
function flip(id:string){ opened.value=opened.value.includes(id)?opened.value.filter(i=>i!==id):[...opened.value,id] }
</script>
<template>
<div :class="['records',{compact}]">
  <article v-for="e in events.filter(e=>!kind||kind===e.kind)" :key="e.id">
    <div class="line-icon"><Icon :name="modules[e.kind].icon" size="19"/></div>
    <div class="record"><div class="record-main">
      <div class="row"><strong>{{e.status}}</strong><span class="minor push">{{e.time}}</span></div>
      <div>{{e.name}} × {{e.quantity}}</div><div class="secondary">{{e.info}}</div>
      <div class="row minor"><span>{{e.kind===1?'运单号':'售后单号'}} {{e.id}}</span>
        <t-button size="small" variant="text" theme="primary" class="push" :aria-expanded="opened.includes(e.id)" @click="flip(e.id)">{{opened.includes(e.id)?'收起':e.kind===1?'物流轨迹':'处理记录'}}<Icon :name="opened.includes(e.id)?'chevron-up':'chevron-down'"/></t-button>
      </div>
      </div>
      <div v-if="opened.includes(e.id)" class="history">
        <div v-for="[time,desc] of e.history" :key="time"><span class="secondary">{{time}}</span> {{desc}}</div>
      </div>
    </div>
  </article>
</div>
</template>
