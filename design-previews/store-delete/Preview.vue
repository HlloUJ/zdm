<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Button as TButton, RadioGroup as TRadioGroup, RadioButton as TRadioButton, DialogCard } from 'tdesign-vue-next';
import { cancelButtonProps } from '@/components/foundation/actions/buttonFunctions';
import { operationConfirmation, dialogButtonProps } from '@/components/foundation/actions/confirmation';
import AdminDialog from '@/components/foundation/AdminDialog.vue';
import AdminConfirmDialog from '@/components/foundation/AdminConfirmDialog.vue';
import Notice from './Notice.vue';
const labels=['重点提示','图标分组','逐项对照','运营问答','居中简版'];
const readVariant=()=>/^#[1-5]$/.test(location.hash) ? Number(location.hash.slice(1)) : 1;
const variant=ref(readVariant());
const state=ref<'pending'|'done'|'attention'>('pending');
const phase=ref<'before'|'after'|null>(null);
const hidden=ref<number[]>([]);
const title='是否彻底删除门店“12312”？';
const result='门店“12312”已删除';
const width='min(508px, 94vw)';
const submit=dialogButtonProps('delete',operationConfirmation('彻底删除'));
const reset=()=>{phase.value=null;hidden.value=[]};
watch(variant,()=>{location.hash=String(variant.value);reset()});
window.addEventListener('hashchange',()=>{variant.value=readVariant()});
const name=computed(()=> '0'+variant.value+'　'+labels[variant.value-1]);
function close(i:number){ if(!hidden.value.includes(i)) hidden.value.push(i) }
</script>

<template>
  <main>
    <header>
      <h1>门店彻底删除</h1>
      <span>设计预览 · 仅使用模拟数据</span>
      <TButton variant="outline" @click="phase='before'">模拟删除流程</TButton>
    </header>
    <nav aria-label="选择设计">
      <button v-for="(label,i) in labels" :key="label" :aria-pressed="variant===i+1" @click="variant=i+1">0{{ i+1 }}　{{ label }}</button>
    </nav>
    <div class="controls"><span>删除后的状态</span>
      <TRadioGroup v-model="state" @change="reset">
        <TRadioButton value="pending">处理中</TRadioButton>
        <TRadioButton value="done">已完成</TRadioButton>
        <TRadioButton value="attention">需核查</TRadioButton>
      </TRadioGroup>
    </div>
    <article>
      <div class="caption"><h2>{{ name }}</h2><span>门店管理　/　已归档</span></div>
      <div class="pair">
        <section v-for="i in [0,1]" :key="i">
          <h3>{{ i ? '删除后' : '删除前' }}</h3>
          <TButton v-if="hidden.includes(i)" variant="outline" @click="hidden=hidden.filter(n=>n!==i)">重新查看{{ i?'结果':'确认' }}弹窗</TButton>
          <div v-else class="sample">
            <DialogCard width="100%" placement="center" :header="i ? result : title" :footer="!i" :confirm-btn="submit" :cancel-btn="cancelButtonProps()"
              @cancel="close(i)" @close-btn-click="close(i)" @confirm="phase='after'">
              <Notice :key="variant+'-'+state" :variant="variant" :after="!!i" :state="state"/>
            </DialogCard>
          </div>
        </section>
      </div>
    </article>
    <AdminConfirmDialog :visible="phase==='before'" function="delete" action="彻底删除" object-type="门店" :title="title" :width="width"
      @confirm="phase='after'" @close="phase==='before' && reset()" @cancel="reset">
      <Notice v-if="phase==='before'" :variant="variant" :after="false" :state="state"/>
    </AdminConfirmDialog>
    <AdminDialog :visible="phase==='after'" :header="result" :width="width" confirm-function="close" :confirmation="{kind:'none'}" :footer="false" @close="reset">
      <Notice v-if="phase==='after'" :variant="variant" :after="true" :state="state"/>
    </AdminDialog>
  </main>
</template>
<style scoped>
main {max-width:1200px;margin:auto;padding:24px 16px 40px}
header,.controls,.caption,nav {display:flex;align-items:center;gap:16px;flex-wrap:wrap}
header {margin-bottom:24px}
header span {margin-right:auto}
h1 {font:var(--td-font-headline-small);color:var(--td-text-color-primary)}
nav {gap:24px;border-bottom:1px solid var(--td-component-border)}
nav button {cursor:pointer;background:transparent;border:none;padding:10px 4px;font:var(--td-font-body-large);color:inherit;border-bottom:2px solid transparent}
nav button[aria-pressed=true] {color:var(--td-brand-color);border-color:currentColor;font-weight:600}
.controls {margin:24px 0}
article {padding:24px 32px 40px;background:var(--td-bg-color-secondarycontainer);border-radius:var(--td-radius-large)}
.caption {justify-content:space-between;margin-bottom:24px}
h2 {font:var(--td-font-title-large);color:var(--td-text-color-primary)}
.pair {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px}
section {width:100%;max-width:508px;justify-self:center}
h3 {font:var(--td-font-title-small);margin:0 0 12px;color:var(--td-text-color-secondary)}
.sample {width:100%;max-width:none}
@media(max-width:1080px){.pair{grid-template-columns:1fr}article{padding:20px 12px 32px}nav{gap:8px}main{padding:16px 8px}}
</style>
