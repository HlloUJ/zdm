<script setup lang="ts">
import {onBeforeUnmount,ref} from 'vue';
import {CloseIcon,DownloadIcon,FileIcon,FileImageIcon,FilePdfIcon,UploadIcon} from 'tdesign-icons-vue-next';
import {adminFeedback} from '@/components/foundation';
import {type UploadFile,type UploadProps} from 'tdesign-vue-next';
import {buttonTheme} from '@/components/foundation/actions/buttonFunctions';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';

const props=defineProps<{number:number}>();
const model=defineModel<UploadFile[]>({required:true});
// 多选时各文件会在父组件下一次渲染前分别回调，按本笔本地清单逐个合并。
const files=ref<UploadFile[]>([...model.value]);
function publish(next:UploadFile[]){
  files.value=next;
  model.value=next;
}
const preview=ref<UploadFile>();
const limit=5;
const isImage=(file:UploadFile)=>file.raw?.type.startsWith('image/');
const fileSize=(bytes=0)=>bytes<1024?bytes+' B':bytes<1048576?Math.ceil(bytes/1024)+' KB':(bytes/1048576).toFixed(1)+' MB';
const request:NonNullable<UploadProps['requestMethod']>=async input=>{
  const file=Array.isArray(input)?input[0]:input;
  if(!file.raw || files.value.length>=limit) return {status:'fail',error:'每笔最多 5 个附件',response:{}};
  if(!file.raw.size || file.raw.size>5*1024*1024) {
    const error='请选择非空且不超过 5 MiB 的凭证';
    adminFeedback.warning(error);
    return {status:'fail',error,response:{}};
  }
  const url=URL.createObjectURL(file.raw);
  publish([...files.value,{...file,url,status:'success'}]);
  return {status:'success',response:{url}};
};
function remove(file:UploadFile){
  publish(files.value.filter(item=>item.url!==file.url));
  if(file.url) URL.revokeObjectURL(file.url);
}
onBeforeUnmount(()=>files.value.forEach(file=>{if(file.url) URL.revokeObjectURL(file.url)}));
</script>

<template>
  <div class="proof-files">
    <div class="proof-controls">
      <t-upload :files="files" theme="file" multiple :max="limit" allow-upload-duplicate-file
        :disabled="files.length>=limit" :request-method="request" :use-mock-progress="false"
        :upload-all-files-in-one-request="false" :input-attributes="{'aria-label':'第 '+props.number+' 笔上传凭证'}"
        :image-viewer-props="{visible:false}">
        <template #trigger>
          <t-button :theme="buttonTheme('upload')" variant="outline" :disabled="files.length>=limit">
            <template #icon><UploadIcon/></template>上传凭证
          </t-button>
        </template>
        <template #file-list-display><span hidden /></template>
      </t-upload>
      <span class="proof-count">图片或文件，单个 ≤ 5 MiB，已选 {{files.length}} / {{limit}} 个</span>
    </div>
    <ul v-if="files.length" aria-label="本笔收款凭证" class="proof-list">
      <li v-for="file in files" :key="file.url" class="proof-row">
        <FileImageIcon v-if="isImage(file)" size="18px"/>
        <FilePdfIcon v-else-if="file.raw?.type==='application/pdf'" size="18px"/>
        <FileIcon v-else size="18px"/>
        <t-link v-if="isImage(file)" hover="color" :theme="buttonTheme('preview')" tabindex="0"
          :title="file.name" @click="preview=file" @keydown.enter.prevent="preview=file">
          <span class="proof-name">{{file.name}}</span>
        </t-link>
        <t-link v-else :href="file.url" :download="file.name" hover="color" :theme="buttonTheme('preview')" :title="file.name">
          <span class="proof-name">{{file.name}}</span><DownloadIcon/>
        </t-link>
        <span class="proof-size">{{fileSize(file.size)}}</span>
        <t-button variant="text" theme="default" shape="square" size="small" :aria-label="'移除附件 '+file.name" @click="remove(file)">
          <template #icon><CloseIcon/></template>
        </t-button>
      </li>
    </ul>
    <AdminMediaPreviewDialog v-if="preview" :visible="!!preview" :header="'第 '+number+' 笔收款凭证'"
      @update:visible="value=>{if(!value) preview=undefined}">
      <img :src="preview.url" :alt="preview.name" @error="adminFeedback.error('图片无法预览，请检查文件')"/>
    </AdminMediaPreviewDialog>
  </div>
</template>

<style scoped>
.proof-files {width:100%;min-width:0}
.proof-controls {display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
.proof-count,.proof-size {color:var(--td-text-color-secondary);font:var(--td-font-body-small)}
.proof-list {margin:8px 0 0;padding:0;list-style:none}
.proof-row {display:grid;grid-template-columns:18px minmax(0,1fr) auto 24px;align-items:center;gap:8px;min-height:34px;color:var(--td-text-color-secondary)}
.proof-row + .proof-row {border-top:1px solid var(--td-component-stroke)}
.proof-name {min-width:0;max-width:100%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
</style>
