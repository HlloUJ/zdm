<template>
  <main class="login-wrapper light scene stone lounge">
    <header class="signature">
      <span class="wordmark" role="img" aria-label="装点猫"></span>
      <span>管理后台</span>
    </header>
    <div class="lounge-photo" aria-hidden="true">
      <img class="wall" :src="stone" alt="" />
      <img class="room-photo" :src="stone" alt="" />
    </div>
    <section class="entry" aria-label="登录">
      <div class="greeting">
        <h1>欢迎登录</h1>
        <h2>装点猫管理后台</h2>
      </div>
      <slot />
    </section>
  </main>
</template>

<script setup lang="ts">
import stone from './art/stone.png';
</script>

<style scoped>
:global(html:has(.login-wrapper.stone)) { overflow-y: auto; scrollbar-gutter: auto; }
.scene {
  position: relative;
  isolation: isolate;
  display: grid;
  min-height: 100vh;
  min-height: 100svh;
  place-items: center;
  overflow: clip;
}
.signature {
  position: absolute;
  top: clamp(30px, 5vh, 60px);
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-m);
  font: var(--td-font-title-medium);
}
.wordmark {
  display: block;
  width: 83px;
  height: 30px;
  margin-block: 3px;
  /* 仍取原图右侧的 1848 × 802 字标，收低字形并保持与右侧文字居中。 */
  background: url('./art/logo.png') right 64.26% / 188.48% 190.02% no-repeat;
}
.entry { min-width: 0; }
.lounge {
  --form-width: min(368px, 37vw);
  --form-start: calc(23.5vw - var(--form-width) / 2);
  background: #ffeeda;
  color: #372316;
  padding-block: 92px;
}
.lounge-photo {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
}
.lounge-photo img {
  display: block;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
}
.lounge-photo .wall { display: none; }
.lounge .signature { left: var(--form-start); }
.lounge .entry {
  width: var(--form-width);
  justify-self: start;
  margin-left: var(--form-start);
  margin-bottom: 32px;
}
.lounge h1 { font: var(--td-font-display-medium); }
.lounge h2 {
  font: var(--td-font-body-medium);
  color: #49321f;
  letter-spacing: .04em;
  margin-top: 8px;
}
.lounge .greeting { margin-bottom: 38px; }

@media (max-width: 800px), (max-aspect-ratio: 11/10) {
  .lounge {
    grid-template-columns: 100%;
    grid-template-rows: auto auto;
    align-content: start;
    padding: 0 0 68px;
    gap: 24px;
  }
  .lounge-photo {
    position: relative;
    inset: auto;
    grid-area: 1 / 1;
    width: 100%;
    aspect-ratio: 1184 / 860;
    height: auto;
  }
  .lounge .signature { display: none; }
  .lounge .entry {
    grid-area: 2 / 1;
    justify-self: center;
    margin: 0;
    width: min(368px, 100% - 48px);
  }
  .lounge .greeting { margin-bottom: 24px; }
  .lounge h1 { font: var(--td-font-headline-medium); }
  .lounge h2 { margin-top: 6px; }
}

/* 17 的构图基准是 1184 × 860。保持原稿的裁边上限和表单布局。 */
.stone .lounge-photo {
  container-type: size;
  --frame-height: min(100cqh, 100cqw * 860 / 1184);
}
.stone .lounge-photo img {
  position: absolute;
  inset: auto 0 0 auto;
  width: 100%;
  height: var(--frame-height);
  object-position: 46% 18%;
  mask-image: none;
}

/* 原片是 3:2。宽屏只延展小样左边的空墙和地面，完整显示原图高度。 */
@container (aspect-ratio > 3/2) {
  .stone .lounge-photo .room-photo { width: 150cqh; }
  .stone .lounge-photo .wall {
    display: block;
    z-index: 1;
    left: 0;
    width: calc((100cqw - 102cqh) / .32);
    object-fit: fill;
    mask-image: linear-gradient(to right, black 27%, transparent 33%),
      linear-gradient(black 75%, transparent 81%);
    mask-composite: intersect;
  }
  /* 围巾单独按原比例定位。两侧之间用原图的空地面柔和衔接。 */
  .stone .lounge-photo::before,
  .stone .lounge-photo::after {
    content: '';
    position: absolute;
    z-index: 2;
    background-image: url('./art/stone.png');
    background-repeat: no-repeat;
    mask-composite: intersect;
  }
  .stone .lounge-photo::before {
    inset: 73% 110cqh 0 0;
    background-size: 990% 1067%;
    background-position: 16% 88%;
    mask-image: linear-gradient(transparent, black 25%),
      linear-gradient(to left, transparent, black 2cqh);
  }
  .stone .lounge-photo::after {
    inset: 0 auto 0 0;
    width: 40cqh;
    background-size: 150cqh 100%;
    mask-image: linear-gradient(transparent 74%, black 79%),
      linear-gradient(to right, black 94%, transparent);
  }
}

/* 接近方形的窗口只在顶部补墙面，保持锤头和底部的取景。 */
@container (aspect-ratio < 1184/860) {
  .stone .lounge-photo .wall {
    display: block;
    top: 0;
    bottom: auto;
    /* 只延展锤头上方的 4%，避免补出的墙面再次出现锤头。 */
    height: calc(var(--frame-height) + (100cqh - var(--frame-height)) / .04);
    object-fit: fill;
  }
  .stone .lounge-photo .room-photo {
    mask-image: linear-gradient(transparent, black 4%);
  }
}
</style>
