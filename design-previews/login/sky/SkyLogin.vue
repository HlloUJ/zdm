<template>
  <SkyLoginScene v-if="airy" :class="{ compact }">
    <LoginForm />
  </SkyLoginScene>
  <main v-else class="sky original">
    <header class="signature">
      <span class="wordmark" role="img" aria-label="装点猫"></span>
      <span>管理后台</span>
    </header>
    <div class="sky-art" aria-hidden="true">
      <img :src="scene" alt="" />
    </div>
    <section class="entry" aria-label="登录">
      <div class="greeting">
        <h1>欢迎登录</h1>
        <h2>装点猫管理后台</h2>
      </div>
      <LoginForm />
    </section>
  </main>
</template>

<script setup lang="ts">
import { ref, onUnmounted } from 'vue';
import LoginForm from '../LoginForm.vue';
import SkyLoginScene from '@/pages/login/SkyLoginScene.vue';
import scene from './sky.png';

const compare = import.meta.env.MODE === 'compact';
const airy = compare || import.meta.env.MODE === 'airy';
const compact = ref(compare);

if (compare) {
  const switchLayout = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'ArrowLeft') compact.value = false;
    if (event.key === 'ArrowRight') compact.value = true;
  };
  window.addEventListener('keydown', switchLayout);
  onUnmounted(() => window.removeEventListener('keydown', switchLayout));
}
</script>
