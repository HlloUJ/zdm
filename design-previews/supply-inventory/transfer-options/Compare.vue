<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from 'vue'
import { JumpIcon, RefreshIcon } from 'tdesign-icons-vue-next'
import { layoutFor, layouts, picker, heading } from './plans'

const plan=ref(layoutFor(location.hash.slice(1)))
const sample=ref(new URLSearchParams(location.search).get('sample')==='selected'?'selected':'empty')
const frame=ref<HTMLIFrameElement>()
const version=ref(0)
const link=computed(()=>(picker?'picker':'confirm')+'.html?plan='+plan.value.id+(picker?'&sample='+sample.value:''))
const src=ref(link.value)
let closed=false
function onMessage(event:MessageEvent){
  if(event.source===frame.value?.contentWindow && event.data?.type==='transfer-closed') closed=true
}
function show(){
  plan.value=layoutFor(location.hash.slice(1))
  if(closed) return reset()
  frame.value?.contentWindow?.postMessage({type:'transfer-layout',id:plan.value.id},'*')
}
function reset(){
  closed=false
  src.value=link.value+'&view='+(++version.value)
}
window.addEventListener('hashchange',show)
window.addEventListener('message',onMessage)
onBeforeUnmount(()=>{
  window.removeEventListener('hashchange',show)
  window.removeEventListener('message',onMessage)
})
</script>
<template>
  <div class="picker-review">
    <header>
      <strong>{{heading}}</strong>
      <nav aria-label="切换方案">
        <a v-for="item in layouts" :key="item.id" :href="'#'+item.id" @click="item.id===plan.id && closed && reset()"
          :aria-current="item.id===plan.id?'page':undefined">{{item.id}} {{item.label}}</a>
      </nav>
      <div class="picker-tools">
        <t-select v-if="picker" v-model="sample" aria-label="示例" :options="[{label:'未选择',value:'empty'},{label:'预选 3 处',value:'selected'}]" @change="reset"/>
        <t-button theme="default" variant="text" aria-label="重置当前方案" title="重置当前方案" shape="square" @click="reset">
          <template #icon><RefreshIcon/></template>
        </t-button>
        <t-link theme="primary" hover="color" :href="link" target="_blank" rel="noopener">
          独立打开 <template #suffixIcon><JumpIcon/></template>
        </t-link>
      </div>
    </header>
    <iframe ref="frame" :title="heading+'独立设计稿'" :src="src" @load="show"></iframe>
  </div>
</template>
<style scoped>
.picker-review { height:100dvh; display:flex; flex-direction:column; background:var(--td-bg-color-container) }
header,nav,.picker-tools {display:flex; align-items:center; white-space:nowrap}
header {padding:0 24px; gap:24px; border-bottom:1px solid var(--td-component-stroke); color:var(--td-text-color-primary)}
strong {font:var(--td-font-mark-large); padding-right:24px; border-right:1px solid var(--td-component-stroke)}
nav {gap:24px; overflow:auto; scrollbar-width:none}
nav a {padding:16px 0 12px; font:var(--td-font-body-medium); color:var(--td-text-color-secondary); text-decoration:none; border-bottom:2px solid transparent}
nav a[aria-current],nav a:hover {color:var(--td-brand-color)}
nav a[aria-current] {font:var(--td-font-mark-medium); border-color:currentColor}
nav a:focus-visible {outline:2px solid var(--td-brand-color); outline-offset:-2px}
.picker-tools {margin-left:auto; gap:12px}
.picker-tools :deep(.t-select__wrap) {width:116px}
iframe {width:100%; min-height:0; flex:1; border:none}
@media(max-width:1130px){header {padding:0 16px;gap:16px}header strong {display:none}nav{gap:16px}}
@media(max-width:900px){header {flex-wrap:wrap;gap:0;padding-bottom:8px}nav{width:100%; justify-content:space-between}.picker-tools{margin-top:6px}}
</style>
