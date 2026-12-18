<script setup lang="ts">
import { ref, computed } from 'vue';
import { MoveIcon, AddIcon, DeleteIcon } from 'tdesign-icons-vue-next';
import AdminDialog from '@/components/foundation/AdminDialog.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import table from '../selection-grid/assets/14.jpg';
import round from '../selection-grid/assets/04.jpg';
import steel from '../selection-grid/assets/05.jpg';
import gold from '../selection-grid/assets/06.jpg';
import Picture from './Picture.vue';

let seq=0;
const row=(name='',src='')=>({id:++seq,name,src});
const example=()=>[
  {name:'商品规格',active:true,rows:[row('米色洞石长餐桌  1600 × 800 mm',table),row('米色洞石长餐桌  1800 × 900 mm'),row('奶油白金纹圆桌  直径 1200 mm',round),row('奶油白金纹圆桌  直径 1400 mm')]},
  {name:'款式',active:true,rows:[row('哑黑梯形桌腿',steel),row('香槟金 U 形桌腿',gold),row('枪灰色 X 形桌腿')]},
  {name:'高度',active:true,rows:[row('700 mm'),row('750 mm')]},
  {name:'材质',active:false,rows:[row('不锈钢')]},
];
const groups=ref(example());
const mode=ref(location.hash==='#layered'?'layered':'single');
const single=computed(()=>mode.value==='single');
const visible=ref(true), pictureGroup=ref('款式'), zoom=ref<ReturnType<typeof row>>();
const attributes=computed(()=>groups.value.slice(1));
const shown=computed(()=>single.value?groups.value.slice(0,1):attributes.value.filter(g=>g.active));
const withImages=(name:string)=>single.value || pictureGroup.value===name;
const count=computed(()=>groups.value.find(g=>g.name===pictureGroup.value)?.rows.filter(r=>r.src).length || 0);
const next=ref<string|null>(null);
function switchGroup(name:string) {
  next.value=name===pictureGroup.value?'':name;
  if(!count.value) apply();
}
function apply() {
  groups.value.find(g=>g.name===pictureGroup.value)?.rows.forEach(r=>r.src='');
  pictureGroup.value=next.value || '';
  next.value=null;
}
function reset(){groups.value=example();pictureGroup.value='款式'}
let dragId=0;
function move(group:typeof groups.value[number],to:number){
  const from=group.rows.findIndex(r=>r.id===dragId);
  if(from>=0)group.rows.splice(to,0,group.rows.splice(from,1)[0]!);
}
let saved=JSON.stringify(groups.value), savedGroup=pictureGroup.value;
function close(save=false){
  if(save){saved=JSON.stringify(groups.value);savedGroup=pictureGroup.value}
  else{groups.value=JSON.parse(saved);pictureGroup.value=savedGroup}
  visible.value=false;
}
</script>
<template>
  <main v-if="!visible"><t-button @click="visible=true">创建规格</t-button></main>
  <AdminDialog :visible="visible" header="创建商品规格" :confirmation="{kind:'none'}" confirm-function="close"
    width="min(920px, 95vw)" :footer="false" @close="close()">
    <div class="spec-dialog">
      <t-radio-group v-model="mode">
        <t-radio value="single">单层展示：自定义填写规格</t-radio>
        <t-radio value="layered">分层展示：选择标准属性构建规格</t-radio>
      </t-radio-group>
      <div v-if="!single" class="selected-tags">
        <button v-for="g in attributes" :key="g.name" class="spec-attr-tag" :class="{active:g.active}"
          :disabled="pictureGroup===g.name" @click="g.active=!g.active"><MoveIcon/>{{ g.name }}</button>
        <span class="hint">仅可为一个销售属性上传图片</span>
      </div>
      <div class="rows">
        <section v-for="g in shown" :key="g.name" :class="{layer:!single,photos:withImages(g.name)}">
          <div v-if="!single" class="attribute">
            <span class="spec-group-title"><MoveIcon/>{{ g.name }}</span>
            <t-checkbox :checked="pictureGroup===g.name" @change="switchGroup(g.name)">上传规格图片</t-checkbox>
          </div>
          <div v-else class="line heading">
            <span></span><span>规格图片</span><span>商品规格</span><span>操作</span>
          </div>
          <div class="line entry" v-for="(v,i) in g.rows" :key="v.id" @dragover.prevent @drop.prevent="move(g,i)">
            <span class="handle" draggable="true" @dragstart="dragId=v.id" @dragend="dragId=0" title="拖拽调整顺序"><MoveIcon size="17px"/></span>
            <Picture v-if="withImages(g.name)" :label="v.name" :src="v.src" @preview="zoom=v" @change="v.src=$event"/>
            <t-input v-model="v.name" :placeholder="'请输入'+g.name"/>
            <div class="operations">
              <t-button :theme="buttonTheme('delete')" variant="text" shape="square" :disabled="g.rows.length===1"
                :aria-label="'删除'+v.name" @click="g.rows.splice(i,1)"><DeleteIcon size="17px"/></t-button>
              <t-button v-if="i===g.rows.length-1" theme="primary" variant="outline" shape="square"
                :aria-label="single?'新增规格项':'新增属性值'" @click="g.rows.push(row())"><AddIcon size="17px"/></t-button>
            </div>
          </div>
        </section>
      </div>
      <div class="spec-dialog-footer">
        <span class="hint">图片选填，每项限 1 张</span>
        <t-button :theme="buttonTheme('reset')" variant="text" @click="reset">重置</t-button>
        <t-button :theme="buttonTheme('create')" @click="close(true)">{{ formConfirmationText('create') }}</t-button>
        <t-button variant="base" :theme="buttonTheme('cancel')" @click="close()">取消</t-button>
      </div>
    </div>
  </AdminDialog>
  <AdminMediaPreviewDialog :visible="!!zoom" :header="zoom?.name || '规格图片'" @update:visible="zoom=undefined">
    <img v-if="zoom" :src="zoom.src" :alt="zoom.name"/>
  </AdminMediaPreviewDialog>
  <t-dialog :visible="next!==null" :header="next?'切换图片属性':'取消上传规格图片'" :confirm-btn="next?'确认切换':'确认取消'"
    @close="next=null" @confirm="apply">将清除「{{ pictureGroup }}」下已上传的 {{ count }} 张规格图片，是否继续？</t-dialog>
</template>
<style scoped>
main{height:100%;display:grid;place-items:center}
.spec-dialog{grid-template-rows:auto minmax(0,1fr) auto;max-height:calc(100dvh - 190px)}
.spec-dialog:has(.selected-tags){grid-template-rows:auto auto minmax(0,1fr) auto}
.rows{overflow:auto;min-height:0}
section{border:1px solid var(--td-component-stroke);border-radius:var(--td-radius-medium)}
section+section{margin-top:16px}
.attribute,.heading{background:var(--td-bg-color-secondarycontainer);border-radius:var(--td-radius-medium) var(--td-radius-medium) 0 0}
.attribute{display:flex;align-items:center;justify-content:space-between;min-height:44px;padding:0 20px}
.line{display:grid;grid-template-columns:24px minmax(100px,1fr) 96px;gap:16px;align-items:center;padding:10px 16px}
.photos .line{grid-template-columns:24px 80px minmax(100px,1fr) 96px}
.heading{color:var(--td-text-color-primary);font:var(--td-font-mark-medium)}
.heading span:nth-child(2),.handle{text-align:center}
.heading span:last-child{padding-left:16px}
.entry{border-top:1px solid var(--td-component-stroke)}
.handle{cursor:grab;color:var(--td-text-color-placeholder)}
.operations{display:flex;gap:10px}
.hint{color:var(--td-text-color-secondary);font:var(--td-font-body-small)}
.spec-dialog-footer{align-items:center}
.spec-dialog-footer .hint{margin-right:auto}
.selected-tags .hint{margin-left:auto}
.spec-attr-tag:disabled{cursor:default}
@media(max-width:660px){.line{padding-inline:6px;gap:4px}.photos .line{grid-template-columns:18px 64px minmax(84px,1fr) 72px}.operations{gap:4px}.spec-dialog-footer .hint{display:none}}
</style>
<style scoped src="../../src/pages/finished-stock/shared/index.css"></style>
