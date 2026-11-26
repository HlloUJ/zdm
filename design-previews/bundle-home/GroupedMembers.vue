<template>
  <dl class="bh-member-groups" :class="{ 'bh-member-groups--compact': compact }">
    <div v-for="group in groupMembers(members)" :key="group.kind" class="bh-member-group">
      <dt>{{ group.kind }}</dt>
      <dd class="bh-priced-grid">
        <MemberLine v-for="member in group.members" :key="member.product.id" :member="member"
          :mode="compact ? 'text' : 'line'" meta="none" priced />
      </dd>
    </div>
  </dl>
</template>
<script setup lang="ts">
import { groupMembers, type Member } from './fixtures';
import MemberLine from './MemberLine.vue';
defineProps<{ members: Member[]; compact?: boolean }>();
</script>
