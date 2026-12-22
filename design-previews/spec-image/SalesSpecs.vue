<script setup lang="ts">
import { computed,h } from 'vue';
import type { PrimaryTableCol } from 'tdesign-vue-next';
import AdminSectionCard from '@/components/foundation/AdminSectionCard.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import DecimalInput from '@/components/DecimalInput.vue';
import SpecPriceInput from '@/pages/finished-stock/management/components/SpecPriceInput.vue';
import { createSpecEditorCellSpan } from '@/pages/finished-stock/shared/inlineRemovedSpecs';
import { useSpecTableLayout } from '@/pages/finished-stock/shared/useSpecTableLayout';
import type { LayeredSpecField, SpecRow } from '@/pages/finished-stock/shared/finishedStockPageModel';
import type { buildFinishedStockTemplateFields } from '@/pages/finished-stock/shared/finishedStockTemplateFields';
const props = defineProps<{
  rows: SpecRow[];
  fields: LayeredSpecField[];
  attributes: ReturnType<typeof buildFinishedStockTemplateFields>;
  imageColumn: string|null;
  thumbnails: Record<number,string>;
}>();
const emit = defineEmits<{preview:[{name:string;src:string}]; edit:[]}>();
const keys = computed(()=>props.fields.length ? props.fields : ['specText']);
const remaining = computed(()=>props.attributes.filter(field=>!props.fields.includes(field.key)));
const span = computed(()=>createSpecEditorCellSpan(props.rows,props.fields));
const required = (name:string)=>()=>h('span',[h('span',{class:'spec-required-star',style:{color:'var(--td-error-color)'}},'*'),name]);
const base = computed<PrimaryTableCol[]>(()=>[
  ...keys.value.map(key=>({colKey:key,title:props.attributes.find(f=>f.key===key)?.label ?? '商品规格'})),
  {colKey:'cost',title:required('成本价'),minWidth:80},
  {colKey:'quantity',title:required('数量'),minWidth:80},
  ...remaining.value.map(field=>({colKey:field.key,title:field.label})),
  {colKey:'operation',title:'操作',align:'left',fixed:'right'},
]);
const {tableElement,contentWidth,columns} = useSpecTableLayout(base,computed(()=>new Map()),computed(()=>false));
</script>

<template>
  <div class="sales-preview">
    <AdminSectionCard class="form-section" aria-label="销售信息">
      <h2 class="form-section-title">销售信息</h2>
      <t-form :data="{}" label-width="100px" colon>
        <t-form-item label="销售规格" required-mark>
          <div ref="tableElement" class="spec-table-block spec-table-block--stable-feedback">
            <t-table row-key="id" :data="rows" :columns="columns" :rowspan-and-colspan="span"
              :table-content-width="contentWidth" table-layout="auto" bordered hover>
              <template v-for="key in keys" :key="key" #[key]="{row}">
                <div class="spec-name-cell">
                  <button v-if="key===imageColumn && thumbnails[row.id]" type="button" class="spec-thumbnail"
                    :aria-label="'查看'+row[key]+'大图'" @click="emit('preview',{name:row[key],src:thumbnails[row.id]})">
                    <img :src="thumbnails[row.id]" :alt="row[key]" />
                  </button>
                  <span>{{ row[key] || '-' }}</span>
                </div>
              </template>
              <template #cost="{row}">
                <SpecPriceInput class="decimal-input" v-model="row.cost" label="价格" placeholder="请输入价格" :submitted="false" validation-deferred/>
              </template>
              <template #quantity="{row}">
                <div class="quantity-editor">
                  <DecimalInput v-model="row.quantity" :decimal-places="0" theme="normal" :min="0" placeholder="请输入数量"/>
                </div>
              </template>
              <template v-for="field in remaining" :key="field.key" #[field.key]="{row}">
                <t-select v-if="field.type==='select'" v-model="row[field.key]" clearable :placeholder="'请选择'+field.label">
                  <t-option v-for="v in field.options" :key="v" :value="v" :label="v"/>
                </t-select>
                <t-input v-else v-model="row[field.key]" :placeholder="'请输入'+field.label"/>
              </template>
              <template #operation><t-link :theme="buttonTheme('delete')" hover="color">删除</t-link></template>
            </t-table>
            <div class="spec-table-actions">
              <t-button :theme="buttonTheme('batch-fill')" variant="outline"><template #icon><t-icon name="edit"/></template>批量填写</t-button>
              <t-button :theme="buttonTheme('edit')" variant="outline" @click="emit('edit')"><template #icon><t-icon name="setting"/></template>编辑规格</t-button>
            </div>
          </div>
        </t-form-item>
      </t-form>
    </AdminSectionCard>
  </div>
</template>
<style scoped src="../../src/pages/finished-stock/shared/index.css"></style>
<style scoped>
.sales-preview{padding:var(--zdm-admin-page-padding-y) var(--zdm-admin-page-padding-x)}
.spec-thumbnail{
  display:flex;flex:0 0 40px;width:40px;height:40px;overflow:hidden;
  border:1px solid var(--td-component-stroke);border-radius:var(--td-radius-medium);
  background:var(--td-bg-color-container);padding:0;cursor:zoom-in;
}
.spec-thumbnail:hover,.spec-thumbnail:focus-visible{border-color:var(--td-brand-color)}
.spec-thumbnail img{width:100%;height:100%;object-fit:cover}
</style>
