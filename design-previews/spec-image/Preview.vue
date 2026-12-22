<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import AdminDialog from '@/components/foundation/AdminDialog.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { formConfirmationText, operationConfirmation } from '@/components/foundation/actions/confirmation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import DecimalInput from '@/components/DecimalInput.vue';
import { fieldFeedback } from '@/utils/formValidation';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { useFinishedStockSpecDialog } from '@/pages/finished-stock/shared/useFinishedStockSpecDialog';
import { useFinishedStockSpecRows } from '@/pages/finished-stock/shared/finishedStockSpecRows';
import { buildFinishedStockTemplateFields } from '@/pages/finished-stock/shared/finishedStockTemplateFields';
import type { SpecMode, SpecRow, SpecGroup, SpecValue, SingleSpecItem, LayeredSpecField } from '@/pages/finished-stock/shared/finishedStockPageModel';
import table from '../selection-grid/assets/14.jpg';
import round from '../selection-grid/assets/04.jpg';
import steel from '../selection-grid/assets/05.jpg';
import gold from '../selection-grid/assets/06.jpg';
import Picture from './Picture.vue';
import SalesSpecs from './SalesSpecs.vue';
const specRows = ref<SpecRow[]>([]);
const confirmedMode = ref<SpecMode>('single');
const fields = ref<LayeredSpecField[]>([]);
const photoField = ref<LayeredSpecField | null>(null);
const thumbnails = ref<Record<number,string>>({});
let originalImages:Record<number,string> = {};


const specFormRoot = ref<HTMLElement>();
const specDialogVisible = ref(false);
const specMode = ref<SpecMode>('single');
const validatedSpecDraftIds = ref(new Set<number>());
const specDraftFieldStatus = (value: string, id: number) =>
  validatedSpecDraftIds.value.has(id) && !value?.trim() ? 'error' : undefined;
const images = ref<Record<number,string>>({});
const zoom = ref<{name:string; src:string}>();
let seq = 0;
const createSingleSpecItem = (text='', imageUploaded=false) => ({id: ++seq, text, imageUploaded});
const createSpecValue = (value='', imageUploaded=false) => ({id: ++seq, value, imageUploaded});
const singleSpecs = ref<SingleSpecItem[]>([]);
const salesAttributeFields = ref(buildFinishedStockTemplateFields(1, [], ['款式','高度','材质','颜色'].map(
  (name, i) => ({key:'attribute_'+(i+1),name,values:[]})
), null, []));
Object.assign(salesAttributeFields.value[2]!, {type:'select', options:['不锈钢','碳钢','铝合金']});
const specGroups = reactive<SpecGroup[]>(salesAttributeFields.value.map(f => ({
  field:f.key, name:f.label, selected:false, withImage:false, values:[createSpecValue()],
})));
const salesAttributeByKey = (key: LayeredSpecField) => salesAttributeFields.value.find(f=>f.key===key);
const {createBaseSpecRow} = useFinishedStockSpecRows(()=>++seq,()=>specMode.value,()=>undefined,()=>[]);
const {
  specFormMode, openSpecDialog, closeSpecDialog, specDraftError, specModeConfirmVisible, specModeConfirmMessage,
  requestSpecModeChange, confirmSpecModeChange, draggedSpecValue, startSpecValueDrag, dropSpecValue,
  draggedSpecField, startSpecGroupDrag, dropSpecGroup, selectedSpecGroups, addSingleSpec, removeSingleSpec,
  isSavedSingleSpec, isDuplicateSingleSpec, isDuplicateSpecValue, isSpecOptionSelected, canAddSpecValue,
  addSpecValue, removeSpecValue, isSpecGroupDisabled, canDragSpecGroup, toggleSpecGroup, resetSpecDialog,
  specStructureLocked, lockedLayeredValueIds, confirmCreateSpec: generateRows,
} = useFinishedStockSpecDialog({
  onValidationFailed:()=>specFormRoot.value?.querySelector<HTMLInputElement>('.t-is-error input')?.focus(),
  stageRemovedSpecs:()=>{}, validatedSpecDraftIds, lockSavedSpecs:ref(false), specRows,
  specMode, singleSpecs, specGroups, specDialogVisible, confirmedSpecMode:confirmedMode,
  confirmedLayeredFields:fields, confirmedSpecDimensions:ref([]), confirmedImageField:photoField,
  salesAttributeFields, createSingleSpecItem, createSpecValue, createBaseSpecRow, salesAttributeByKey,
});
function specAttributeFeedback(group:SpecGroup, value:SpecValue) {
  const duplicate = isDuplicateSpecValue(group,value);
  const missing = specDraftFieldStatus(value.value,value.id);
  return fieldFeedback(duplicate || !!missing, duplicate ? '属性值重复' : controlPlaceholder(group.name,'input'));
}
function normalizeSpecAttribute(_group:SpecGroup,value:SpecValue){ value.value=value.value.trim() }
const imageGroup = computed(() => selectedSpecGroups.value.find(group => group.withImage));
function toggleImages(group: SpecGroup, checked: boolean) {
  if (checked && imageGroup.value && imageGroup.value !== group) return;
  group.withImage = checked;
}

function showExample() {
  openSpecDialog();
  images.value={};
  if (location.hash==='#layered' || location.hash==='#sales-layered') {
    requestSpecModeChange('layered');
    const [style,height,material] = salesAttributeFields.value.map(field =>
      specGroups.find(group => group.field === field.key)!);
    style.selected = height.selected = material.selected = true;
    style.withImage = true;
    material.values = [createSpecValue('不锈钢')];
    style.values=['哑黑梯形','香槟金 U 形','枪灰 X 形'].map(s=>createSpecValue(s));
    height.values=['700 mm','750 mm'].map(s=>createSpecValue(s));
    images.value[style.values[0].id]=steel;
    images.value[style.values[1].id]=gold;
  } else {
    singleSpecs.value=['米色洞石长餐桌  1600 × 800 mm','米色洞石长餐桌  1800 × 900 mm','奶油白金纹圆桌  直径 1200 mm','奶油白金纹圆桌  直径 1400 mm'].map(s=>createSingleSpecItem(s));
    images.value[singleSpecs.value[0].id]=table;
    images.value[singleSpecs.value[2].id]=round;
  }
}
// Keep image assignments independent of the currently open, cancellable draft.
function confirmCreateSpec() {
  for (const item of singleSpecs.value) item.imageUploaded=!!images.value[item.id];
  for (const group of selectedSpecGroups.value) {
    for (const value of group.values) value.imageUploaded=group.withImage && !!images.value[value.id];
  }
  generateRows();
  if (specDialogVisible.value) return;
  const field = photoField.value;
  const byRow: Record<number,string> = {};
  specRows.value.forEach((row,index) => {
    const id = row.mode==='single' ? singleSpecs.value[index]?.id : field && row._specValueIds?.[field];
    if (id != null && images.value[id]) byRow[row.id] = images.value[id];
  });
  thumbnails.value = byRow;
}
function editSpecs() {
  openSpecDialog(true);
  const draft: Record<number,string> = {};
  if (confirmedMode.value==='single') {
    for (const item of singleSpecs.value) {
      if (item.sourceRow) draft[item.id] = thumbnails.value[item.sourceRow.id] || '';
    }
  } else {
    for (const group of selectedSpecGroups.value) {
      group.withImage = group.field===photoField.value;
      if (!group.withImage) continue;
      for (const value of group.values) {
        const row = specRows.value.find(r => r.specGroupIds?.[group.field]===value.groupId);
        if (row) draft[value.id] = thumbnails.value[row.id] || '';
      }
    }
  }
  originalImages = draft;
  images.value = {...draft};
}
function resetDraft(){
  resetSpecDialog();
  images.value={...originalImages};
}
showExample();
// Only direct list examples contain sample form values. The creation dialog still starts blank.
if (location.hash.startsWith('#sales-')) {
  confirmCreateSpec();
  const colors = ['哑黑色','香槟金','枪灰色'];
  specRows.value.forEach((row, i) => {
    const single = row.mode === 'single';
    row.cost = (single ? [1680,1880,1580,1760][i] : [320,340,460,480,360,380][i]).toFixed(2);
    row.quantity = [12,8,15,10,6,18][i];
    row.attribute_4 = single ? (i < 2 ? '米色' : '奶油白') : colors[Math.floor(i/2)];
    if (single) {
      row.attribute_1 = i < 2 ? '长桌' : '圆桌';
      row.attribute_2 = '750 mm';
    }
  });
}
</script>
<template>
  <SalesSpecs v-if="specRows.length && !specDialogVisible"
    :rows="specRows" :fields="fields" :attributes="salesAttributeFields"
    :image-column="confirmedMode==='single' ? 'specText' : photoField"
    :thumbnails="thumbnails" @preview="zoom=$event" @edit="editSpecs"/>
  <main v-else-if="!specDialogVisible"><t-button @click="showExample">创建规格</t-button></main>
    <AdminDialog
      v-model:visible="specDialogVisible"
      :confirmation="{ kind: 'none' }"
      confirm-function="close"
      :header="specFormMode === 'edit' ? '编辑商品规格' : '创建商品规格'"
      width="920px"
      :footer="false"
      @close="closeSpecDialog"
    >
      <div ref="specFormRoot" class="spec-dialog">
        <t-radio-group :value="specMode" :disabled="specStructureLocked" @change="requestSpecModeChange">
          <t-radio value="single">单层展示：自定义填写规格</t-radio>
          <t-radio value="layered">分层展示：选择标准属性构建规格</t-radio>
        </t-radio-group>

        <t-alert v-if="specDraftError" data-form-error="true" theme="error" :message="specDraftError" />
        <div v-if="specMode === 'single'" class="single-spec-editor">
          <div class="spec-section-title">商品规格</div>
          <div class="single-spec-list">
            <div
              v-for="(item, index) in singleSpecs"
              :key="item.id"
              class="single-spec-row"
              @dragover.prevent
              @drop.prevent="dropSpecValue($event, null, singleSpecs, item.id)"
            >
              <span
                class="spec-value-drag-handle"
                draggable="true"
                title="拖拽调整规格顺序"
                @dragstart.stop="startSpecValueDrag($event, null, item.id)"
                @dragend="draggedSpecValue = null"
              >
                <t-icon name="move" />
              </span>
              <Picture
                :label="item.text" :src="images[item.id] || ''"
                @change="images[item.id]=$event"
                @preview="zoom={name:item.text, src:images[item.id]}"
              />
              <t-input
                v-model="item.text"
                :disabled="isSavedSingleSpec(item)"
                v-bind="
                  fieldFeedback(
                    isDuplicateSingleSpec(item) || specDraftFieldStatus(item.text, item.id),
                    isDuplicateSingleSpec(item) ? '规格名称重复' : '请输入商品规格',
                  )
                "
                placeholder="请输入商品规格"
              />
              <t-button shape="square" variant="text" :theme="buttonTheme('delete')" aria-label="删除规格项" title="删除规格项" :disabled="isSavedSingleSpec(item)" @click="removeSingleSpec(index)">
                <t-icon name="delete" />
              </t-button>
              <t-button
                :class="{ 'spec-add-hidden': index !== singleSpecs.length - 1 }"
                shape="square"
                :theme="buttonTheme('create')"
                variant="outline"
                title="新增规格项"
                aria-label="新增规格项"
                @click="addSingleSpec"
              >
                <t-icon name="add" />
              </t-button>
            </div>
          </div>
        </div>

        <div v-else class="layered-spec-editor">
          <div class="selected-tags">
            <button
              v-for="group in specGroups"
              :key="group.field"
              type="button"
              :draggable="canDragSpecGroup(group)"
              :disabled="isSpecGroupDisabled(group) && !canDragSpecGroup(group)"
              :aria-disabled="isSpecGroupDisabled(group)"
              :title="specStructureLocked ? (group.selected ? '拖拽调整属性顺序' : undefined) : isSpecGroupDisabled(group) ? '最多选择 3 个销售属性' : '拖拽调整属性顺序，点击选择属性'"
              :class="['spec-attr-tag', { active: group.selected, disabled: isSpecGroupDisabled(group) }]"
              @dragstart="startSpecGroupDrag($event, group.field)"
              @dragover.prevent
              @drop.prevent="dropSpecGroup(group.field)"
              @dragend="draggedSpecField = null"
              @click="toggleSpecGroup(group)"
            >
              <t-icon name="move" />
              {{ group.name }}
            </button>
          </div>
          <div v-if="!specGroups.length" class="layered-empty">当前分类暂无已发布的属性模板</div>
          <div v-else-if="!selectedSpecGroups.length" class="layered-empty">请选择销售属性标签</div>
          <div
            v-for="group in selectedSpecGroups"
            :key="group.field"
            class="spec-group"
            @dragover.prevent
            @drop.prevent="dropSpecGroup(group.field)"
          >
            <div
              class="spec-group-head"
              draggable="true"
              title="拖拽调整属性顺序"
              @dragstart="startSpecGroupDrag($event, group.field)"
              @dragend="draggedSpecField = null"
            >
              <div class="spec-group-title">
                <t-icon name="move" />
                <span v-if="salesAttributeByKey(group.field)?.required" style="color: var(--td-error-color)">* </span
                >{{ group.name }}
              </div>
              <t-checkbox
                :checked="group.withImage"
                :disabled="!!imageGroup && imageGroup !== group"
                :title="imageGroup && imageGroup !== group ? '请先取消「' + imageGroup.name + '」的添加图片' : '添加图片'"
                @change="toggleImages(group, $event)"
              >添加图片</t-checkbox>
            </div>
            <div class="layered-values" :class="{ 'with-images': group.withImage }">
              <div
                v-for="(value, index) in group.values"
                :key="value.id"
                class="layered-value-row"
                @dragover.prevent
                @drop.prevent="dropSpecValue($event, group.field, group.values, value.id)"
              >
                <span
                  class="spec-value-drag-handle"
                  draggable="true"
                  title="拖拽调整属性值顺序"
                  aria-label="拖拽调整属性值顺序"
                  @dragstart.stop="startSpecValueDrag($event, group.field, value.id)"
                  @dragend.stop="draggedSpecValue = null"
                >
                  <t-icon name="move" />
                </span>
                <Picture
                  v-if="group.withImage"
                  :label="value.value" :src="images[value.id] || ''"
                  @change="images[value.id]=$event"
                  @preview="zoom={name:value.value, src:images[value.id]}"
                />
                <t-select
                  v-if="salesAttributeByKey(group.field)?.type === 'select'"
                  :value="value.value"
                  :disabled="lockedLayeredValueIds.has(value.id)"
                  v-bind="specAttributeFeedback(group, value)"
                  clearable
                  :placeholder="controlPlaceholder(group.name, 'select')"
                  @change="value.value = String($event ?? '')"
                >
                  <t-option
                    v-for="item in salesAttributeByKey(group.field)?.options"
                    :key="item"
                    :label="item"
                    :value="item"
                    :disabled="isSpecOptionSelected(group, value.id, item)"
                  />
                </t-select>
                <component
                  :is="salesAttributeByKey(group.field)?.valueType === 'number' ? DecimalInput : 't-input'"
                  v-else
                  v-model="value.value"
                  :disabled="lockedLayeredValueIds.has(value.id)"
                  :plain="true"
                  large-number
                  v-bind="specAttributeFeedback(group, value)"
                  :placeholder="controlPlaceholder(group.name, 'input')"
                  @blur="!lockedLayeredValueIds.has(value.id) && normalizeSpecAttribute(group, value)"
                />
                <t-button
                  shape="square"
                  variant="text"
                  :theme="buttonTheme('delete')"
                  aria-label="删除属性值"
                  title="删除属性值"
                  @click="removeSpecValue(group.field, value.id)"
                >
                  <t-icon name="delete" />
                </t-button>
                <t-button
                  :theme="buttonTheme('create')"
                  :class="{ 'spec-add-hidden': index !== group.values.length - 1 || !canAddSpecValue(group) }"
                  shape="square"
                  variant="outline"
                  aria-label="新增属性值"
                  title="新增属性值"
                  @click="addSpecValue(group.name)"
                >
                  <t-icon name="add" />
                </t-button>
              </div>
            </div>
          </div>
        </div>

        <div class="spec-dialog-footer">
          <t-button :theme="buttonTheme('reset')" variant="text" @click="resetDraft">重置</t-button>
          <t-button data-form-submit :theme="buttonTheme('create')" @click="confirmCreateSpec">{{
            formConfirmationText(specFormMode)
          }}</t-button>
          <t-button :theme="buttonTheme('cancel')" variant="base" @click="closeSpecDialog">取消</t-button>
        </div>
      </div>
    </AdminDialog>
    <AdminDialog
      v-model:visible="specModeConfirmVisible"
      :confirmation="operationConfirmation('切换展示模式')"
      confirm-function="edit"
      header="是否切换规格展示模式？"
      cancel-btn="取消"
      @confirm="confirmSpecModeChange"
      @cancel="specModeConfirmVisible = false"
      @close="specModeConfirmVisible = false"
    >
      {{ specModeConfirmMessage }}
    </AdminDialog>
  <AdminMediaPreviewDialog :visible="!!zoom" :header="zoom?.name || '规格图片'" @update:visible="zoom=undefined">
    <img v-if="zoom" :src="zoom.src" :alt="zoom.name"/>
  </AdminMediaPreviewDialog>
</template>
<style scoped src="../../src/pages/finished-stock/shared/index.css"></style>
<style scoped>
main{height:100%;display:grid;place-items:center}
.spec-group-head {
  justify-content: flex-start;
  gap: var(--td-comp-margin-xl);
}
.single-spec-row, .with-images .layered-value-row {
  grid-template-columns: auto auto minmax(0, 1fr) auto auto;
}
</style>
