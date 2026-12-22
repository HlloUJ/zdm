<script setup lang="ts">
import { ref } from 'vue';
import { AdminMediaPreviewDialog } from '@/components/foundation';
import type { SpecImage } from '@/services/finishedProducts';

defineProps<{ image?: SpecImage | null; field: string; label: string }>();
const visible = ref(false);
</script>

<template>
  <template v-if="image?.url && image.field === field">
    <button type="button" class="spec-thumbnail" :aria-label="'查看' + label + '大图'" @click.stop="visible = true">
      <img :src="image.url" :alt="label" />
    </button>
    <AdminMediaPreviewDialog v-if="visible" attach="body" v-model:visible="visible" :header="label">
      <img :src="image.url" :alt="label" />
    </AdminMediaPreviewDialog>
  </template>
</template>

<style scoped>
.spec-name-cell > .spec-thumbnail {
  margin-right: 0;
}

.spec-thumbnail {
  display: inline-flex;
  vertical-align: middle;
  margin-right: var(--td-comp-margin-s);
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  overflow: hidden;
  border: 1px solid var(--td-component-stroke);
  border-radius: var(--td-radius-medium);
  background: var(--td-bg-color-container);
  padding: 0;
  cursor: zoom-in;
}

.spec-thumbnail:hover, .spec-thumbnail:focus-visible {
  border-color: var(--td-brand-color);
}

.spec-thumbnail img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
