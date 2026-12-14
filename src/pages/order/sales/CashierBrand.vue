<template>
  <span class="mascot-lockup" :class="{ 'mascot-lockup--compact': compact }">
    <img class="mascot-lockup__icon" :src="mascot" alt="" width="40" height="40" draggable="false" />
    <span class="mascot-lockup__label">收银台</span>
  </span>
</template>

<script setup lang="ts">
import mascot from './assets/cashier-mascot.png';

defineProps<{ compact?: boolean }>();
</script>

<style scoped>
.mascot-lockup {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: #203852;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", var(--td-font-family);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  transition: transform 240ms cubic-bezier(0.22, 0.8, 0.3, 1);
}
.mascot-lockup__icon { display: block; flex: none; width: 40px; height: 40px; }
.mascot-lockup__label {
  inline-size: 3em;
  text-align: center;
  white-space: nowrap;
  transform: translateY(1px);
  transition: opacity 160ms ease-out;
}
.mascot-lockup--compact { transform: translateX(-10px); }
.mascot-lockup--compact .mascot-lockup__label { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .mascot-lockup,
  .mascot-lockup__label { transition: none; }
}
</style>
