import { computed, ref, type Ref } from 'vue';
import { adminFeedback } from '@/components/foundation';
import type { FinishedSpecDimension } from '@/services/finishedProducts';
import { materializeLayeredSpec, rebuildLayeredSpecs, specIdentity } from '../management/specModeConversion';
import { orderLayeredRows } from '../management/layeredSpecs';
import type {
  LayeredSpecField,
  SingleSpecItem,
  SpecGroup,
  SpecMode,
  SpecRow,
  SpecValue,
  LayeredSpecDraft,
} from './finishedStockPageModel';
import type { buildFinishedStockTemplateFields } from './finishedStockTemplateFields';

type SalesField = ReturnType<typeof buildFinishedStockTemplateFields>[number];
interface SpecDialogContext {
  onValidationFailed: () => unknown;
  validateAttributeDrafts?: () => boolean;
  validateAttributeRows?: (rows: SpecRow[], fields: LayeredSpecField[]) => boolean;
  stageRemovedSpecs: (rowIds: ReadonlySet<number>) => void;
  validatedSpecDraftIds: Ref<Set<number>>;
  lockSavedSpecs: Readonly<Ref<boolean>>;
  specRows: Ref<SpecRow[]>;
  specMode: Ref<SpecMode>;
  singleSpecs: Ref<SingleSpecItem[]>;
  specGroups: SpecGroup[];
  specDialogVisible: Ref<boolean>;
  confirmedSpecMode: Ref<SpecMode>;
  confirmedLayeredFields: Ref<LayeredSpecField[]>;
  confirmedSpecDimensions: Ref<FinishedSpecDimension[]>;
  confirmedImageField: Ref<LayeredSpecField | null>;
  salesAttributeFields: Readonly<Ref<SalesField[]>>;
  createSingleSpecItem: (text?: string, imageUploaded?: boolean) => SingleSpecItem;
  createSpecValue: (value?: string, imageUploaded?: boolean) => SpecValue;
  createBaseSpecRow: (partial: Partial<SpecRow>) => SpecRow;
  salesAttributeByKey: (key: LayeredSpecField) => SalesField | undefined;
}

/** Specification drafts used by both supply-chain product editors. */
export function useFinishedStockSpecDialog({
  onValidationFailed,
  validateAttributeDrafts,
  validateAttributeRows,
  stageRemovedSpecs,
  validatedSpecDraftIds,
  lockSavedSpecs,
  specRows,
  specMode,
  singleSpecs,
  specGroups,
  specDialogVisible,
  confirmedSpecMode,
  confirmedLayeredFields,
  confirmedSpecDimensions,
  confirmedImageField,
  salesAttributeFields,
  createSingleSpecItem,
  createSpecValue,
  createBaseSpecRow,
  salesAttributeByKey,
}: SpecDialogContext) {
  const specFormMode = ref<'create' | 'edit'>('create');
  const openSpecDialog = (preserveCurrent = false) => {
    specFormMode.value = preserveCurrent === true ? 'edit' : 'create';
    validatedSpecDraftIds.value = new Set();
    clearSpecDraft();
    if (preserveCurrent && specRows.value.length) hydrateSpecDialogFromRows();
    if (specMode.value === 'single') {
      singleSpecs.value.forEach((item, index) => {
        item.sourceRow = cloneSpecDraft(specRows.value[index]);
      });
    } else {
      useLinkedLayeredDrafts.value = true;
      layeredSpecDrafts.value = specRows.value.map((row) => createLinkedSpecDraft(row));
      linkedSpecStructure.value = currentSpecStructure();
    }
    specModeChanged.value = false;
    specOpeningDraft = captureSpecDraft();
    specDialogVisible.value = true;
  };
  const closeSpecDialog = () => {
    specModeConfirmVisible.value = false;
    cancelImageRemoval();
    specDialogVisible.value = false;
  };
  const layeredSpecDrafts = ref<LayeredSpecDraft[]>([]);
  const removedValueIds = ref(new Set<number>());
  const removedLayeredDrafts = computed(() => layeredSpecDrafts.value.filter((draft) =>
    Object.values(draft.valueIds).some((id) => id != null && removedValueIds.value.has(id)),
  ));
  const remainingLayeredDrafts = computed(() => {
    const removed = new Set(removedLayeredDrafts.value.map((draft) => draft.id));
    return layeredSpecDrafts.value.filter((draft) => !removed.has(draft.id));
  });
  const hasLockedSpecStructure = (row: SpecRow) =>
    (lockSavedSpecs.value && row.skuId != null) || (row.mode === 'layered' && row.reactivatedFromSkuId != null);
  const specStructureLocked = computed(() => specRows.value.some(hasLockedSpecStructure));
  const isSavedSingleSpec = (item: SingleSpecItem) => lockSavedSpecs.value && item.sourceRow?.skuId != null;
  const lockedLayeredValueIds = computed(() => {
    if (!specStructureLocked.value) return new Set<number>();
    return new Set(
      layeredSpecDrafts.value
        .filter((draft) => hasLockedSpecStructure(draft.sourceRow))
        .flatMap((draft) => Object.values(draft.valueIds))
        .filter((id) => id !== undefined),
    );
  });
  const useLinkedLayeredDrafts = ref(false);
  const linkedSpecStructure = ref('');
  const currentSpecStructure = () =>
    JSON.stringify(
      specGroups
        .filter((group) => group.selected)
        .map((group) => [group.field, group.values.map((value) => value.id).sort((a, b) => a - b)])
        .sort(([left], [right]) => String(left).localeCompare(String(right))),
    );
  const specDraftError = ref('');
  const cloneSpecDraft = <T>(value: T): T => (value == null ? value : JSON.parse(JSON.stringify(value)));
  const captureSpecDraft = () =>
    cloneSpecDraft({
      mode: specMode.value,
      singles: singleSpecs.value,
      groups: specGroups,
      layered: layeredSpecDrafts.value,
      useLinkedRows: useLinkedLayeredDrafts.value,
      linkedStructure: linkedSpecStructure.value,
    });
  let specOpeningDraft: ReturnType<typeof captureSpecDraft> | undefined;
  const createLinkedSpecDraft = (source: SpecRow): LayeredSpecDraft => {
    const row = cloneSpecDraft(source);
    const valueIds: LayeredSpecDraft['valueIds'] = {};
    specGroups.forEach((group) => {
      const value = normalizeLayeredValue(group.field, String(row[group.field] ?? ''));
      const groupId = row.specGroupIds?.[group.field];
      const match = groupId
        ? group.values.find((item) => item.groupId === groupId)
        : group.values.find((item) => item.id === row._specValueIds?.[group.field])
          ?? group.values.find((item) => value && normalizeLayeredValue(group.field, item.value) === value);
      if (match) valueIds[group.field] = match.id;
    });
    return {
      id: row.id,
      sourceRow: row,
      valueIds,
    };
  };
  const specModeChanged = ref(false);
  const specModeConfirmVisible = ref(false);
  const pendingSpecMode = ref<SpecMode>('single');
  const specModeConfirmMessage =
    '您正在从【单层展示】切换至【分层展示】。本次切换将清空已填写的规格数据，请按分层结构重新配置。点击下方「重置」可恢复本次打开时的配置。';
  const requestSpecModeChange = (value: unknown) => {
    if (specStructureLocked.value || (value !== 'single' && value !== 'layered') || value === specMode.value) return;
    if (value === 'layered' && singleSpecs.value.some((item) => item.text.trim())) {
      pendingSpecMode.value = value;
      specModeConfirmVisible.value = true;
      return;
    }
    handleSpecModeChange(value);
  };
  const confirmSpecModeChange = () => {
    specModeConfirmVisible.value = false;
    if (specDialogVisible.value) handleSpecModeChange(pendingSpecMode.value);
  };
  const handleSpecModeChange = (value: SpecMode) => {
    if (value === specMode.value) return;
    clearSpecDraft(false);
    specModeChanged.value = true;
    specMode.value = value;
  };
  const materializeSpecDraft = (draft: LayeredSpecDraft): SpecRow =>
    materializeLayeredSpec(draft.sourceRow, draft.valueIds, selectedSpecGroups.value);
  const clearSpecDraft = (resetMode = true) => {
    validatedSpecDraftIds.value = new Set();
    specDraftError.value = '';
    layeredSpecDrafts.value = [];
    removedValueIds.value.clear();
    useLinkedLayeredDrafts.value = false;
    linkedSpecStructure.value = '';
    if (resetMode) {
      specMode.value = 'single';
    }
    singleSpecs.value = [createSingleSpecItem()];
    specGroups.forEach((group) => {
      group.selected = false;
      group.withImage = false;
      group.values = [createSpecValue()];
    });
  };
  const draggedSpecValue = ref<{
    field: LayeredSpecField | null;
    id: number;
  } | null>(null);
  const startSpecValueDrag = (event: DragEvent, field: LayeredSpecField | null, id: number) => {
    draggedSpecField.value = null;
    draggedSpecValue.value = { field, id };
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(id));
    }
  };
  const dropSpecValue = <T extends { id: number }>(
    event: DragEvent, field: LayeredSpecField | null, values: T[], targetId: number,
  ) => {
    const source = draggedSpecValue.value;
    if (!source) return;
    event.stopPropagation();
    draggedSpecValue.value = null;
    if (source.field !== field) return;
    const sourceIndex = values.findIndex((value) => value.id === source.id);
    const targetIndex = values.findIndex((value) => value.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;
    const [value] = values.splice(sourceIndex, 1);
    values.splice(targetIndex, 0, value);
  };
  const draggedSpecField = ref<LayeredSpecField | null>(null);
  const startSpecGroupDrag = (event: DragEvent, field: LayeredSpecField) => {
    draggedSpecValue.value = null;
    draggedSpecField.value = field;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', field);
    }
  };
  const dropSpecGroup = (targetField: LayeredSpecField) => {
    const sourceIndex = specGroups.findIndex((group) => group.field === draggedSpecField.value);
    const targetIndex = specGroups.findIndex((group) => group.field === targetField);
    draggedSpecField.value = null;
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;
    if (specStructureLocked.value && (!specGroups[sourceIndex].selected || !specGroups[targetIndex].selected)) return;
    const [group] = specGroups.splice(sourceIndex, 1);
    specGroups.splice(targetIndex, 0, group);
  };
  const selectedSpecGroups = computed(() => specGroups.filter((group) => group.selected));
  const selectedImageGroup = computed(() => selectedSpecGroups.value.find((group) => group.withImage));
  const addSingleSpec = () => {
    singleSpecs.value.push(createSingleSpecItem());
  };
  const removeSingleSpec = (index: number) => {
    const item = singleSpecs.value[index];
    if (!item || isSavedSingleSpec(item)) return;
    if (singleSpecs.value.length <= 1) {
      adminFeedback.warning('至少需要输入一个商品规格');
      return;
    }
    singleSpecs.value.splice(index, 1);
  };
  const isDuplicateSingleSpec = (current: SingleSpecItem) => {
    const text = current.text.trim();
    return text !== '' && singleSpecs.value.some((item) => item.id !== current.id && item.text.trim() === text);
  };
  const isDuplicateSpecValue = (group: SpecGroup, current: SpecValue) => {
    if (salesAttributeByKey(group.field)?.type === 'select') return false;
    const value = (current.value ?? '').trim();
    return value !== '' && group.values.some((item) => item.id !== current.id && (item.value ?? '').trim() === value);
  };
  const isSpecOptionSelected = (group: SpecGroup, currentId: number, option: string) =>
    group.values.some((value) => value.id !== currentId && value.value === option);
  const canAddSpecValue = (group: SpecGroup) => {
    const field = salesAttributeByKey(group.field);
    return field?.type !== 'select' || group.values.length < (field.options?.length ?? 0);
  };
  const addSpecValue = (name: string) => {
    const group = specGroups.find((item) => item.name === name);
    if (!group || !canAddSpecValue(group)) return;
    group.values.push(createSpecValue());
  };
  const openingGroups = () => specOpeningDraft?.groups.filter((group) => group.selected) ?? [];
  const addedValueIds = () => {
    const original = new Set(openingGroups().flatMap((group) => group.values.map((value) => value.id)));
    return new Set(selectedSpecGroups.value.flatMap((group) =>
      group.values.filter((value) => value.value.trim() && !original.has(value.id)).map((value) => value.id),
    ));
  };
  const removeSpecValue = (field: LayeredSpecField, valueId: number) => {
    const group = specGroups.find((item) => item.field === field);
    if (!group) return;
    const index = group.values.findIndex((value) => value.id === valueId);
    if (index < 0) return;
    const usedBy = (draft: LayeredSpecDraft) => draft.valueIds[field] === valueId;
    const linked = layeredSpecDrafts.value.some(usedBy);
    if (group.values.length <= 1) {
      adminFeedback.warning(linked ? '至少保留一个规格' : '至少需要输入一个属性值');
      return;
    }
    if (linked && remainingLayeredDrafts.value.every(usedBy) && !addedValueIds().size) {
      adminFeedback.warning('至少保留一个规格');
      return;
    }
    if (linked) removedValueIds.value.add(valueId);
    group.values.splice(index, 1);
  };
  const MAX_SPEC_GROUPS = 3;
  const isSpecGroupDisabled = (group: SpecGroup) =>
    specStructureLocked.value || (!group.selected && selectedSpecGroups.value.length >= MAX_SPEC_GROUPS);
  const canDragSpecGroup = (group: SpecGroup) => group.selected || !isSpecGroupDisabled(group);
  const imageRemovalVisible = ref(false);
  let pendingRemoval: { group: SpecGroup; deselect: boolean } | undefined;
  const cancelImageRemoval = () => {
    pendingRemoval = undefined;
    imageRemovalVisible.value = false;
  };
  const requestImageChange = (group: SpecGroup, enabled: boolean, deselect = false): void => {
    if (enabled) {
      if (!selectedImageGroup.value) group.withImage = true;
      return;
    }
    if (group.values.some((value) => value.photo) ||
        specRows.value.some((row) => row.specPhoto?.field === group.field)) {
      pendingRemoval = { group, deselect };
      imageRemovalVisible.value = true;
      return;
    }
    disableImages(group, deselect);
  };
  const disableImages = (group: SpecGroup, deselect: boolean) => {
    group.withImage = false;
    for (const value of group.values) {
      value.photo = undefined;
      value.imageUploaded = false;
    }
    if (deselect) toggleSpecGroup(group);
  };
  const confirmImageRemoval = () => {
    const request = pendingRemoval;
    cancelImageRemoval();
    if (request && specDialogVisible.value && request.group === selectedImageGroup.value) {
      disableImages(request.group, request.deselect);
    }
  };
  const toggleSpecGroup = (group: SpecGroup) => {
    if (isSpecGroupDisabled(group)) return;
    if (group.selected && group.withImage) return requestImageChange(group, false, true);
    group.selected = !group.selected;
    if (!group.selected) {
      group.withImage = false;
      group.values = [createSpecValue()];
      layeredSpecDrafts.value.forEach((draft) => {
        delete draft.valueIds[group.field];
        draft.sourceRow[group.field] = '';
        draft.sourceRow[`${group.field}Image`] = false;
        if (draft.sourceRow._specValueIds) delete draft.sourceRow._specValueIds[group.field];
      });
      return;
    }
  };
  const resetSpecDialog = () => {
    cancelImageRemoval();
    specModeChanged.value = false;
    if (!specOpeningDraft) {
      clearSpecDraft();
      return;
    }
    const saved = cloneSpecDraft(specOpeningDraft);
    specMode.value = saved.mode;
    singleSpecs.value = saved.singles;
    specGroups.splice(0, specGroups.length, ...saved.groups);
    validatedSpecDraftIds.value = new Set();
    layeredSpecDrafts.value = saved.layered;
    removedValueIds.value.clear();
    useLinkedLayeredDrafts.value = saved.useLinkedRows;
    linkedSpecStructure.value = saved.linkedStructure;
    specDraftError.value = '';
  };
  const hydrateSpecDialogFromRows = () => {
    specMode.value = confirmedSpecMode.value;
    if (confirmedSpecMode.value === 'single') {
      singleSpecs.value = specRows.value.map((row) => ({
        ...createSingleSpecItem(row.specText, Boolean(row.specPhoto)), photo: row.specPhoto,
      }));
      if (!singleSpecs.value.length) singleSpecs.value = [createSingleSpecItem()];
      return;
    }
    const dimensionOrder = confirmedLayeredFields.value;
    specGroups.sort((a, b) => {
      const rank = (key: LayeredSpecField) =>
        dimensionOrder.includes(key) ? dimensionOrder.indexOf(key) : dimensionOrder.length;
      return rank(a.field) - rank(b.field);
    });
    const imageField = confirmedImageField.value ?? specRows.value.find(row => row.specPhoto)?.specPhoto?.field;
    specGroups.forEach((group) => {
      group.selected = confirmedLayeredFields.value.includes(group.field);
      group.withImage = group.selected && group.field === imageField;
      const values = new Map<string, SpecValue>();
      for (const row of specRows.value) {
        const value = String(row[group.field] ?? '');
        const groupId = row.specGroupIds?.[group.field];
        const identity = groupId ?? value;
        // Layered controls are batch inputs, never a projection of persisted SKU photos.
        if (!value || values.has(identity)) continue;
        const displayValue = group.field === 'length' ? value.replace('mm', '') : value;
        values.set(identity, {
          ...createSpecValue(displayValue),
          groupId,
          originalValue: normalizeLayeredValue(group.field, value),
        });
      }
      group.values = [...values.values()];
      const dimension = confirmedSpecDimensions.value.find((item) => item.key === group.field);
      if (dimension) group.values.sort((a, b) => dimension.values.indexOf(normalizeLayeredValue(group.field, a.value))
        - dimension.values.indexOf(normalizeLayeredValue(group.field, b.value)));
      if (!group.values.length) group.values = [createSpecValue()];
    });
  };
  const applyLayeredPhotos = (rows: SpecRow[]) => {
    const group = selectedImageGroup.value;
    if (!group) {
      for (const row of rows) row.specPhoto = undefined;
      return;
    }
    const field = group.field;
    const uploads = new Map(group.values.map((value) => [value.id, value.photo]));
    const path = selectedSpecGroups.value.slice(0, selectedSpecGroups.value.indexOf(group) + 1);
    const cellKey = (ids: LayeredSpecDraft['valueIds']) => JSON.stringify(path.map((level) => ids[level.field]));
    // A newly added descendant inherits only its own cell's unambiguous image.
    // Existing rows keep even a deliberate blank or a legacy per-SKU difference.
    const existing = new Set<number>();
    const inherited = new Map<string, SpecRow['specPhoto']>();
    for (const { id, valueIds, sourceRow } of remainingLayeredDrafts.value) {
      existing.add(id);
      const key = cellKey(valueIds);
      const photo = sourceRow.specPhoto?.field === field ? sourceRow.specPhoto : undefined;
      if (!inherited.has(key)) inherited.set(key, photo);
      else if (inherited.get(key)?.mediaId !== photo?.mediaId) inherited.set(key, undefined);
    }
    for (const row of rows) {
      const ids = row._specValueIds ?? {};
      const valueId = ids[field];
      const upload = valueId == null ? undefined : uploads.get(valueId);
      const retained = existing.has(row.id) ? row.specPhoto : inherited.get(cellKey(ids));
      row.specPhoto = upload ?? (retained?.field === field ? retained : undefined);
      row[`${field}Image`] = Boolean(row.specPhoto);
    }
  };
  const confirmCreateSpec = () => {
    if (imageRemovalVisible.value) return;
    specDraftError.value = '';
    validatedSpecDraftIds.value = new Set(
      specMode.value === 'single'
        ? singleSpecs.value.map((item) => item.id)
        : selectedSpecGroups.value.flatMap((group) => group.values.map((item) => item.id)),
    );
    if (specMode.value === 'layered' && selectedSpecGroups.value.length > MAX_SPEC_GROUPS) {
      specDraftError.value = '最多选择 3 个销售属性';
      return onValidationFailed();
    }
    if (specMode.value === 'layered' && !selectedSpecGroups.value.length) {
      specDraftError.value = '请选择销售属性并填写规格属性值';
      return onValidationFailed();
    }
    const hasEmptyValue =
      specMode.value === 'single'
        ? singleSpecs.value.some((item) => !item.text.trim())
        : selectedSpecGroups.value.some((group) => group.values.some((item) => !(item.value ?? '').trim()));
    if (hasEmptyValue) {
      specDraftError.value =
        specMode.value === 'single' ? '商品规格不能为空，请填写后再确认创建' : '请填写所有规格属性值后再确认创建';
      return onValidationFailed();
    }
    if (specMode.value === 'layered' && validateAttributeDrafts && !validateAttributeDrafts())
      return onValidationFailed();
    if (specMode.value === 'single' && singleSpecs.value.some(isDuplicateSingleSpec)) {
      specDraftError.value = '商品规格名称不能重复，请修改后再确认创建';
      return onValidationFailed();
    }
    if (
      specMode.value === 'layered' &&
      selectedSpecGroups.value.some((group) => group.values.some((value) => isDuplicateSpecValue(group, value)))
    ) {
      specDraftError.value = '同一属性的值不能重复，请修改后再确认创建';
      return onValidationFailed();
    }
    const rows =
      specMode.value === 'single'
        ? singleSpecs.value.map((item) =>
            createBaseSpecRow({
              ...cloneSpecDraft(item.sourceRow || {}),
              mode: 'single',
              specText: item.text.trim(),
              specImage: !!item.photo,
              specPhoto: item.photo,
            }),
          )
        : buildLayeredSpecRows();
    if (!rows.length) {
      specDraftError.value = '请至少配置一条商品规格';
      return onValidationFailed();
    }
    const fields = selectedSpecGroups.value.map((group) => group.field);
    if (specMode.value === 'layered' && validateAttributeRows && !validateAttributeRows(rows, fields))
      return onValidationFailed();
    if (specMode.value === 'layered' && rows.some((row) => fields.some((field) => !String(row[field] || '').trim()))) {
      specDraftError.value = '请补充每条规格的属性值后再确认创建';
      return onValidationFailed();
    }
    if (specMode.value === 'layered' && new Set(rows.map((row) => specIdentity(row, fields))).size !== rows.length) {
      specDraftError.value = '规格组合不能重复，请修改后再确认创建';
      return onValidationFailed();
    }
    const savedDimensionNames = new Map(
      specStructureLocked.value ? confirmedSpecDimensions.value.map((dimension) => [dimension.key, dimension.name]) : [],
    );
    if (removedLayeredDrafts.value.length) {
      stageRemovedSpecs(new Set(removedLayeredDrafts.value.map((draft) => draft.id)));
    }
    confirmedSpecDimensions.value =
      specMode.value === 'layered'
        ? selectedSpecGroups.value.map((group) => ({
            key: group.field,
            ...(group.withImage ? { withImage: true } : {}),
            name: savedDimensionNames.get(group.field) ?? group.name,
            values: group.values.map((item) => normalizeLayeredValue(group.field, item.value)),
          }))
        : [];
    confirmedSpecMode.value = specMode.value;
    confirmedLayeredFields.value = specMode.value === 'layered' ? fields : [];
    if (specMode.value === 'layered') applyLayeredPhotos(rows);
    confirmedImageField.value = specMode.value === 'layered' ? selectedImageGroup.value?.field || null : null;
    specRows.value = specMode.value === 'layered' ? orderLayeredRows(rows, confirmedSpecDimensions.value) : rows;
    closeSpecDialog();
    adminFeedback.success('规格表格已生成');
  };
  const normalizeLayeredValue = (field: LayeredSpecField, value: string | null | undefined) => {
    const text = (value ?? '').trim();
    return field === 'length' && text && !text.endsWith('mm') ? `${text}mm` : text;
  };
  const buildLayeredSpecRows = () => {
    const groups = selectedSpecGroups.value;
    const fields = groups.map((group) => group.field);
    const remaining = remainingLayeredDrafts.value;
    const initialGroups = openingGroups();
    const removingValues = removedValueIds.value.size > 0 && initialGroups.length === groups.length
      && initialGroups.every((group) => fields.includes(group.field));
    const additions = removingValues ? addedValueIds() : undefined;
    if (useLinkedLayeredDrafts.value) {
      const rows = remaining.map(materializeSpecDraft);
      const bindingsComplete = remaining.every((draft) =>
        groups.every((group) => group.values.some((value) => value.id === draft.valueIds[group.field])),
      );
      // Removing values keeps surviving combinations, including products with a sparse specification table.
      if (
        (linkedSpecStructure.value === currentSpecStructure() || additions?.size === 0) &&
        bindingsComplete &&
        new Set(rows.map((row) => specIdentity(row, fields))).size === rows.length
      )
        return rows;
    }
    const normalizedGroups = groups.map((group) => ({
      ...group,
      values: group.values
        .map((item) => ({ ...item, value: normalizeLayeredValue(group.field, item.value) }))
        .filter((item) => item.value),
    }));
    const rebuilt = rebuildLayeredSpecs(
      normalizedGroups,
      remaining,
      () => createBaseSpecRow({ mode: 'layered', quantity: null }),
      salesAttributeFields.value.map((field) => field.key),
    );
    if (!additions) return rebuilt;
    const existingIds = new Set(remaining.map((draft) => draft.id));
    return rebuilt.filter((row) => existingIds.has(row.id) ||
      Object.values(row._specValueIds ?? {}).some((id) => id != null && additions.has(id)));
  };
  return {
    specFormMode,
    specModeChanged,
    openSpecDialog,
    closeSpecDialog,
    specDraftError,
    specModeConfirmVisible,
    specModeConfirmMessage,
    requestSpecModeChange,
    confirmSpecModeChange,
    clearSpecDraft,
    draggedSpecValue,
    startSpecValueDrag,
    dropSpecValue,
    draggedSpecField,
    startSpecGroupDrag,
    dropSpecGroup,
    selectedSpecGroups,
    selectedImageGroup,
    requestImageChange,
    imageRemovalVisible,
    confirmImageRemoval,
    cancelImageRemoval,
    addSingleSpec,
    removeSingleSpec,
    isSavedSingleSpec,
    isDuplicateSingleSpec,
    isDuplicateSpecValue,
    isSpecOptionSelected,
    canAddSpecValue,
    addSpecValue,
    removeSpecValue,
    isSpecGroupDisabled,
    canDragSpecGroup,
    toggleSpecGroup,
    resetSpecDialog,
    specStructureLocked,
    lockedLayeredValueIds,
    confirmCreateSpec,
  };
}
