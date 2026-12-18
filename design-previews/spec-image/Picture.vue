<script setup lang="ts">
import { ref } from 'vue';
import { ImageIcon, DeleteIcon, SwapIcon } from 'tdesign-icons-vue-next';
const props = defineProps<{src: string; label: string}>();
const emit = defineEmits<{change:[string]; preview:[]}>();
const menu=ref(false), input=ref<HTMLInputElement>(), failed=ref(false);
const above=ref(false);
function showMenu(event:Event) {
  const slot=event.currentTarget as HTMLElement;
  const bottom=window.innerHeight;
  above.value=bottom-slot.getBoundingClientRect().bottom < 100;
  menu.value=!!props.src;
}
function choose() {
  menu.value=false;
  input.value?.click();
}
async function fileSelected(event:Event) {
  const el=event.target as HTMLInputElement;
  const file=el.files?.[0];
  if(!file) return;
  el.value='';
  const reader=new FileReader();
  reader.onload=async()=>{
    const im=new Image();
    im.src=String(reader.result);
    try { await im.decode(); failed.value=false; emit('change',im.src); }
    catch { failed.value=true; }
  };
  reader.onerror=()=>{failed.value=true};
  reader.readAsDataURL(file);
}
</script>
<template>
  <div class="picture" @mouseenter="showMenu" @mouseleave="menu=false"
    @focusin="showMenu" @focusout="!$event.currentTarget.contains($event.relatedTarget) && (menu=false)"
    @keydown.esc.stop="menu=false">
    <input type="file" ref="input" hidden accept="image/*" @change="fileSelected"/>
    <button type="button" class="photo" :class="{filled:src,active:menu}" :aria-label="(src?'预览':'上传')+label+'规格图片'"
      @click="src ? (menu=false,emit('preview')) : choose()">
      <img draggable="false" v-if="src" :src="src" :alt="label"/><ImageIcon v-else size="17px"/>
    </button>
    <div v-if="menu && src" class="actions" :class="{above}">
      <div>
        <button type="button" @click="choose"><SwapIcon size="16px"/>替换</button>
        <button type="button" @click="menu=false; failed=false; emit('change','')"><DeleteIcon size="16px"/>删除</button>
      </div>
    </div>
    <span v-if="failed" role="alert">请重新选择图片</span>
  </div>
</template>
<style scoped>
.picture{position:relative;width:var(--td-comp-size-m);justify-self:center}
button{font:inherit;color:inherit;padding:0;border:0;cursor:pointer;background:transparent}
.photo{width:var(--td-comp-size-m);height:var(--td-comp-size-m);display:grid;place-items:center;border:1px dashed var(--td-component-border);border-radius:var(--td-radius-medium);color:var(--td-text-color-placeholder);background:var(--td-bg-color-container);overflow:hidden}
.photo.filled{border-style:solid;border-color:var(--td-component-stroke)}
.photo:hover,.photo.active,.photo:focus-visible{color:var(--td-brand-color);border-color:currentColor;background:var(--td-brand-color-light)}
.photo img{width:100%;height:100%;object-fit:cover;min-height:0;min-width:0}
.actions{position:absolute;z-index:9;left:50%;transform:translateX(-50%);top:100%;padding-top:4px;width:108px}
.actions.above{top:auto;bottom:100%;padding:0 0 4px}
.actions>div{background:var(--td-bg-color-container);border-radius:var(--td-radius-medium);padding:4px;box-shadow:var(--td-shadow-2)}
.actions button{display:flex;align-items:center;gap:8px;width:100%;padding:8px 14px;border-radius:var(--td-radius-default);color:var(--td-text-color-primary)}
.actions button:hover,.actions button:focus-visible{background:var(--td-bg-color-container-hover);color:var(--td-brand-color)}
.actions button:last-child:hover{color:var(--td-error-color)}
[role=alert]{color:var(--td-error-color);font:var(--td-font-body-small)}
</style>
