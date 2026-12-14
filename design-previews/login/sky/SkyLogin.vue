<template>
  <main class="sky" :class="{ airy }">
    <header class="signature">
      <span v-if="airy" class="wordmark">装点猫</span>
      <span v-else class="wordmark" role="img" aria-label="装点猫"></span>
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
import LoginForm from '../LoginForm.vue';
import original from './sky.png';
import light from './airy.png';

const airy = import.meta.env.MODE === 'airy';
const scene = airy ? light : original;
</script>
