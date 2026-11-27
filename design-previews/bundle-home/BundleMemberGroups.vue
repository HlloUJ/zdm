<template>
  <dl class="bh-member-groups">
    <template v-for="group in groups" :key="group.kind">
      <dt>{{ group.kind }}</dt>
      <dd class="bh-priced-grid">
        <MemberLine v-for="member in group.members" :key="member.product.id" :member="member" :mode="mode"
          priced meta="none" @detail="$emit('detail', $event)" />
      </dd>
    </template>
  </dl>
</template>

<script setup lang="ts">
import MemberLine from './MemberLine.vue';
import type { Kind, Member, Product } from './fixtures';

defineProps<{ groups: { kind: Kind; members: Member[] }[]; mode?: 'line' | 'text' }>();
defineEmits<{ detail: [product: Product] }>();
</script>
