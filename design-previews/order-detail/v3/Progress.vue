<script setup lang="ts">
import {computed} from 'vue'
import {Icon} from 'tdesign-icons-vue-next'
import {progress,type Stage} from './model'
import {money,type Line,type RecordRow} from '../v2/sample'
const props=defineProps<{item:Line,mode:number,rows:RecordRow[],index:number,count:number}>()
defineEmits<{close:[],step:[offset:number],inspect:[stage:Stage]}>()
const stages=computed(()=>progress(props.item,props.rows))
</script>
<template>
<section :class="['progress-view','mode'+mode]" :aria-label="item.name+'商品进展'">
  <header v-if="mode!==11" class="row progress-heading">
    <strong>{{mode===15?'商品进展':mode===14?item.name:'商品进展'}}</strong>
    <span v-if="mode===14" class="sub">{{item.spec}}　× {{item.qty}}</span>
    <div class="push row" v-if="mode!==13">
      <t-button size="small" variant="text" shape="square" theme="default" :disabled="!index" aria-label="上一件" @click="$emit('step',-1)"><Icon name="chevron-left"/></t-button>
      <span class="sub">{{index+1}} / {{count}}</span>
      <t-button size="small" variant="text" shape="square" theme="default" :disabled="index===count-1" aria-label="下一件" @click="$emit('step',1)"><Icon name="chevron-right"/></t-button>
    </div>
    <t-button :class="{push:mode===13}" size="small" variant="text" theme="default" shape="square" aria-label="关闭进展" @click="$emit('close')"><Icon name="close"/></t-button>
  </header>
  <div v-if="[12,13,15].includes(mode)" class="chosen-product row">
    <img v-if="mode!==13" :src="item.img" alt="">
    <div><strong>{{item.name}}</strong><div class="sub">{{item.spec}}　× {{item.qty}}</div>
      <template v-if="mode===15"><div class="sub">商品编号　{{item.sku}}</div><div class="price">{{money(item.price*item.qty)}}</div></template>
    </div>
  </div>
  <div class="stages">
    <div class="stage" v-for="s of stages" :key="s.key" :class="s.tone">
     <span class="symbol"><Icon :name="mode===12||mode===15?s.icon:s.tone==='done'?'check-circle-filled':s.tone==='error'?'error-circle-filled':s.tone==='wait'?'time':s.icon" :size="mode===11?'15px':'18px'"/></span>
     <span class="stage-name">{{s.title}}</span>
     <strong class="state">{{s.state}}</strong>
     <span class="explain">{{s.summary}}</span>
     <t-button v-if="s.records.length" size="small" :theme="s.tone==='done'?'default':'primary'" variant="text" :aria-label="'查看'+s.title+'记录'" @click="$emit('inspect',s)">{{mode===11||mode===13?'详情':'查看记录'}}<Icon name="chevron-right"/></t-button>
    </div>
  </div>
</section>
</template>
