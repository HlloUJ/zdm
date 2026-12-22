<script setup lang="ts">
import { ref } from 'vue';
import { DeleteIcon, ImageIcon, SwapIcon } from 'tdesign-icons-vue-next';

const props = defineProps<{
  src: string;
  label: string;
  upload: (file: File) => Promise<void>;
  list?: boolean;
  readonly?: boolean;
}>();
const emit = defineEmits<{ remove: []; preview: [] }>();
const input = ref<HTMLInputElement>();
const menu = ref(false);
const busy = ref(false);
const above = ref(false);

function showMenu(event: Event) {
  if (props.list || props.readonly) return;
  const slot = event.currentTarget as HTMLElement;
  above.value = window.innerHeight - slot.getBoundingClientRect().bottom < 100;
  menu.value = !!props.src && !busy.value;
}
function choose() {
  if (props.readonly || busy.value) return;
  menu.value = false;
  input.value?.click();
}
async function fileSelected(event: Event) {
  const el = event.target as HTMLInputElement;
  const file = el.files?.[0];
  if (!file || busy.value || props.readonly) return;
  el.value = '';
  busy.value = true;
  try {
    await props.upload(file);
  } finally {
    busy.value = false;
  }
}
function blur(event: FocusEvent) {
  if (!props.list && !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) menu.value = false;
}
</script>

<template>
  <div
    class="picture"
    :class="{ 'list-picture': list }"
    @mouseenter="showMenu"
    @mouseleave="!list && (menu = false)"
    @focusin="showMenu"
    @focusout="blur"
    @keydown.esc.stop="menu = false"
  >
    <input v-if="!readonly" ref="input" type="file" hidden accept="image/*" @change="fileSelected" />
    <t-popup v-if="list && src" v-model:visible="menu" :disabled="readonly || busy" placement="bottom" trigger="hover">
      <button type="button" class="photo filled spec-thumbnail" :aria-label="'查看' + label + '大图'"
        :disabled="busy" @click.stop="menu = false; emit('preview')">
        <t-loading v-if="busy" size="small" />
        <img v-else draggable="false" :src="src" :alt="label" />
      </button>
      <template v-if="!readonly" #content>
        <div class="list-actions">
          <button type="button" @click="choose"><SwapIcon size="16px" />替换</button>
          <button type="button" @click="menu = false; emit('remove')"><DeleteIcon size="16px" />删除</button>
        </div>
      </template>
    </t-popup>
    <button
      v-else
      type="button"
      class="photo"
      :disabled="busy || readonly"
      :aria-busy="busy"
      :class="{ filled: src, active: menu }"
      :aria-label="(src ? '预览' : '上传') + label + '规格图片'"
      @click="src ? (menu = false, emit('preview')) : choose()"
    >
      <t-loading v-if="busy" size="small" />
      <img v-else-if="src" draggable="false" :src="src" :alt="label" />
      <ImageIcon v-else size="17px" />
    </button>
    <div v-if="!list && menu && src" class="actions" :class="{ above }">
      <div>
        <button type="button" @click="choose"><SwapIcon size="16px" />替换</button>
        <button type="button" @click="menu = false; emit('remove')"><DeleteIcon size="16px" />删除</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.picture {
  position: relative;
  width: var(--td-comp-size-m);
  justify-self: center;
}

button {
  font: inherit;
  color: inherit;
  padding: 0;
  border: 0;
  cursor: pointer;
  background: transparent;
}

.photo {
  width: var(--td-comp-size-m);
  height: var(--td-comp-size-m);
  display: grid;
  place-items: center;
  border: 1px dashed var(--td-component-border);
  border-radius: var(--td-radius-medium);
  color: var(--td-text-color-placeholder);
  background: var(--td-bg-color-container);
  overflow: hidden;
}

.list-picture {
  width: 40px;
  flex: 0 0 40px;
}

.list-picture .photo {
  width: 40px;
  height: 40px;
}

.list-picture .spec-thumbnail {
  cursor: zoom-in;
}

.photo:disabled {
  cursor: not-allowed;
  color: var(--td-text-color-disabled);
  background: var(--td-bg-color-component-disabled);
}

.photo.filled {
  border-style: solid;
  border-color: var(--td-component-stroke);
}

.photo:not(:disabled):hover, .photo.active, .photo:focus-visible {
  color: var(--td-brand-color);
  border-color: currentColor;
  background: var(--td-brand-color-light);
}

.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  min-height: 0;
  min-width: 0;
}

.actions {
  position: absolute;
  z-index: 9;
  left: 50%;
  transform: translateX(-50%);
  top: 100%;
  padding-top: 4px;
  width: 108px;
}

.actions.above {
  top: auto;
  bottom: 100%;
  padding: 0 0 4px;
}

.actions > div {
  background: var(--td-bg-color-container);
  border-radius: var(--td-radius-medium);
  padding: 4px;
  box-shadow: var(--td-shadow-2);
}

:is(.actions, .list-actions) button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 14px;
  border-radius: var(--td-radius-default);
  color: var(--td-text-color-primary);
}

:is(.actions, .list-actions) button:hover, :is(.actions, .list-actions) button:focus-visible {
  background: var(--td-bg-color-container-hover);
  color: var(--td-brand-color);
}

:is(.actions, .list-actions) button:last-child:hover {
  color: var(--td-error-color);
}
</style>
