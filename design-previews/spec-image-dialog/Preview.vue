<script setup lang="ts">
import { computed, ref } from 'vue';
import { AddIcon, DeleteIcon, MoveIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import AdminDialog from '@/components/foundation/AdminDialog.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import PicturePanel from './PicturePanel.vue';
import Backdrop from './Backdrop.vue';
import { combinations, fixtures, initial, type Combination, type Group } from './samples';

const params = new URLSearchParams(location.search);
const plan = Number(params.get('plan')) || 1;
const visible = ref(true);
const viewed = ref<Combination>();
const openPreview = ref(false);
const starting = { groups:initial(), level:params.get('level')==='3'?3:2, images:fixtures() };
const saved = ref(starting);
const copy = <T,>(o:T):T => JSON.parse(JSON.stringify(o));
const editor = ref(copy(starting));
const current = computed(()=>editor.value.level);
const groups = computed(()=>editor.value.groups);
const panelLocation = computed(()=>[1,3].includes(plan)?current.value:0);
const panel = computed(()=>({
  plan, level:current.value, groups:groups.value, images:editor.value.images
}));
const pageRows = computed(()=>combinations(saved.value.groups).map(combo=>{
  const key = combo.values.slice(0,saved.value.level).map(v=>v.id).join('/');
  return { ...combo, photo:saved.value.images[key] };
}));
const dragged = ref('');
let counter=0;
function add(group: Group) {
  group.values.push({id:'draft'+(++counter),text:''});
}
function drop(group:Group,id:string) {
  const from=group.values.findIndex(v=>v.id===dragged.value);
  const at=group.values.findIndex(v=>v.id===id);
  if (from>=0 && at>=0 && from!==at) group.values.splice(at,0,group.values.splice(from,1)[0]);
}
function reset(){editor.value=copy(saved.value)}
function show() {reset();visible.value=true}
function display(item:Combination) { viewed.value=item;openPreview.value=true }
function update(key:string,src:string) {
  if(src) editor.value.images[key]=src;
  else delete editor.value.images[key];
}
function save() {
  for (const group of groups.value) {
    const values=group.values.map(v=>v.text.trim());
    if(values.some(v=>!v)) return MessagePlugin.warning('请补充'+group.name);
    if(new Set(values).size!==values.length) return MessagePlugin.warning(group.name+'不能重复');
  }
  saved.value=copy(editor.value);
  visible.value=false;
  MessagePlugin.success('已更新预览，未写入商品数据');
}
</script>

<template>
  <Backdrop :rows="pageRows" :level="saved.level" :covered="visible" @open="show" />
  <AdminDialog v-model:visible="visible" header="编辑商品规格" :footer="false"
    :width="plan===2?'min(1040px, 96vw)':'min(920px, 96vw)'"
    confirm-function="close" :confirmation="{kind:'none'}" :close-on-overlay-click="false">
    <div class="editor" :class="'variant-'+plan" :data-plan="plan">
      <div class="controls">
        <t-radio-group value="layered" disabled>
          <t-radio value="single">单层展示：自定义填写规格</t-radio>
          <t-radio value="layered">分层展示：选择标准属性构建规格</t-radio>
        </t-radio-group>
        <div class="selected-tags">
          <span class="spec-attr-tag active" v-for="group in groups" :key="group.name"><MoveIcon />{{group.name}}</span>
        </div>
      </div>
      <div class="body-scroll">
        <div class="content" :class="{split:plan===2 && current}">
          <div class="group-stack">
            <div class="spec-group" v-for="(group,i) in groups" :key="group.name" :data-group="i+1">
              <div class="spec-group-head">
                <div class="spec-group-title"><MoveIcon />{{group.name}}</div>
                <t-checkbox :checked="current===i+1" :disabled="!!current && current!==i+1"
                  :title="current && current!==i+1?'请先取消「'+groups[current-1].name+'」的添加图片':'添加图片'"
                  @change="editor.level=$event ? i+1 : 0">添加图片</t-checkbox>
              </div>
              <div class="layered-values">
                <div v-for="(value,j) in group.values" :key="value.id" class="layered-value-row"
                  @dragover.prevent @drop.prevent="drop(group,value.id)">
                  <span class="spec-value-drag-handle" draggable="true" title="拖拽调整属性值顺序"
                    @dragstart="dragged=value.id" @dragend="dragged=''"><MoveIcon /></span>
                  <t-input v-model="value.text" :aria-label="group.name+(j+1)" :placeholder="'请输入'+group.name" />
                  <t-button variant="text" shape="square" :theme="buttonTheme('delete')" :aria-label="'删除'+value.text"
                    :disabled="group.values.length===1" @click="group.values.splice(j,1)"><DeleteIcon /></t-button>
                  <t-button v-if="j===group.values.length-1" variant="outline" shape="square" :theme="buttonTheme('create')"
                    :aria-label="'新增'+group.name" @click="add(group)"><AddIcon /></t-button>
                </div>
              </div>
              <PicturePanel v-if="panelLocation===i+1" v-bind="panel" @change="update" @preview="display"/>
            </div>
          </div>
          <PicturePanel v-if="current && !panelLocation" v-bind="panel" @change="update" @preview="display" />
        </div>
      </div>
      <div class="spec-dialog-footer">
        <t-button :theme="buttonTheme('reset')" variant="text" @click="reset">重置</t-button>
        <t-button data-save :theme="buttonTheme('create')" @click="save">{{formConfirmationText('edit')}}</t-button>
        <t-button :theme="buttonTheme('cancel')" @click="visible=false">取消</t-button>
      </div>
    </div>
  </AdminDialog>
  <AdminMediaPreviewDialog v-model:visible="openPreview" :header="viewed?.label||'规格图片'">
    <img v-if="viewed && openPreview" :src="editor.images[viewed.key]" :alt="viewed.label"/>
  </AdminMediaPreviewDialog>
</template>

<style scoped src="../../src/pages/finished-stock/shared/index.css"></style>
<style scoped>
.editor {display:flex;flex-direction:column;max-height:calc(100dvh - 196px);gap:var(--td-comp-margin-l)}
.body-scroll {min-height:0;overflow:auto;overscroll-behavior:contain}
.controls {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:var(--td-comp-margin-s)}
.editor .spec-attr-tag,.editor .spec-group-head {cursor:default}
.content,.group-stack {display:grid;grid-template-columns:minmax(0,1fr);gap:var(--td-comp-margin-l);align-items:start}
.group-stack {gap:var(--td-comp-margin-m)}
.editor .spec-group {display:grid;grid-template-columns:96px 1fr auto;gap:var(--td-comp-margin-m);align-items:center;min-width:0}
.editor .spec-group-head {display:contents}
.editor .spec-group-head > :last-child {grid-column:3;grid-row:1}
.editor .layered-values {grid-column:2;grid-row:1;grid-template-columns:repeat(2,minmax(0, 1fr));gap:var(--td-comp-margin-s) var(--td-comp-margin-xl);max-width:560px}
.editor .layered-value-row {grid-template-columns:auto minmax(0,1fr) auto 32px;gap:var(--td-comp-margin-xs);align-items:center}
.editor .layered-value-row > :deep(.t-input__wrap) {padding-bottom:0}
.spec-group .panel {grid-column:1/-1;padding-top:var(--td-comp-paddingTB-m);border-top:1px solid var(--td-component-stroke)}
.split {display:grid;grid-template-columns:340px minmax(0,1fr);gap:var(--td-comp-margin-xxl)}
.split .spec-group{grid-template-columns:minmax(0,1fr)}
.split .spec-group-head {display:flex}
.split .layered-values {grid-area:auto;grid-template-columns:minmax(0,1fr)}
.split .panel {padding-top:var(--td-comp-paddingTB-s)}
.variant-4 .spec-group,.variant-5 .spec-group{border:none;padding:0}
.variant-4 .content,.variant-5 .content{gap:var(--td-comp-margin-xl)}
@media(max-height:850px){
  .editor {max-height:calc(100dvh - 180px);gap:var(--td-comp-margin-m)}
  .editor .spec-group {padding-block:var(--td-comp-paddingTB-s);row-gap:var(--td-comp-margin-s)}
  .editor .group-stack {gap:var(--td-comp-margin-s)}
  .variant-4 .spec-group,.variant-5 .spec-group {padding:0}
}
@media(min-width:781px) and (max-height:800px){
  .variant-1 .spec-group {padding-block:var(--td-comp-paddingTB-xs);row-gap:var(--td-comp-margin-xs)}
  .variant-1 .panel {padding-top:var(--td-comp-paddingTB-xs)}
  .variant-1 .group-stack {gap:var(--td-comp-margin-xs)}
}
@media(max-width:930px){
  .split {grid-template-columns:292px minmax(0,1fr);gap:var(--td-comp-margin-m)}
  .editor .spec-group {column-gap:var(--td-comp-margin-s)}
}
@media(max-width:780px) {
  .editor .content,.editor .spec-group {grid-template-columns:minmax(0,1fr)}
  .editor .spec-group-head {display:flex}
  .editor .layered-values {grid-area:auto;max-width:none}
}
@media(max-width:540px) {
  .editor .layered-values {grid-template-columns:minmax(0,1fr)}
  .controls {align-items:flex-start}
  .controls .selected-tags {flex-wrap:wrap}
}
</style>
