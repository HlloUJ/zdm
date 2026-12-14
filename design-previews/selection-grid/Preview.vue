<script setup lang="ts">
import { ref } from 'vue'
import { ShopIcon, ViewListIcon, ChevronDownIcon } from 'tdesign-icons-vue-next'
import { products } from './fixtures'
import ProductGrid from './ProductGrid.vue'

function version() { return /^#0[1-5]$/.test(location.hash) ? location.hash.slice(1) : '01' }
const variant = ref(version())
window.addEventListener('hashchange', () => { variant.value = version(); window.scrollTo(0, 0) })
</script>

<template>
  <div id="selection-center-app" class="selection-center-shell selection-center" data-view="browse">
    <div class="chrome-reserve">
      <div class="sticky-chrome">
        <header class="platform-header">
          <div class="platform-width header-content">
            <div class="identity"><span class="brand-symbol">装</span><span class="center-name">选品中心</span></div>
            <div class="header-tools">
              <span class="store"><ShopIcon />赵云的01号门店</span>
              <t-divider layout="vertical" />
              <t-button theme="primary">商品浏览</t-button>
              <t-button variant="outline"><template #icon><ViewListIcon /></template>选品清单</t-button>
            </div>
          </div>
        </header>
        <section class="market-discovery platform-width">
          <div class="market-search search-shell" role="search" aria-label="商品名称搜索">
            <div class="category-trigger-group">
              <t-button class="category-trigger" theme="default" variant="text">
                <template #icon><ViewListIcon /></template>
                <span class="category-trigger-text"><span>商品分类</span><ChevronDownIcon /></span>
              </t-button>
            </div>
            <t-divider layout="vertical" />
            <t-input size="large" borderless clearable placeholder="请输入商品名称" />
            <t-button size="large" shape="round" theme="primary">搜索</t-button>
          </div>
        </section>
        <div class="quick-filter-row" aria-label="商品筛选">
          <template v-for="(group,i) in [['成品现货','配件'],['未加入门店','已加入门店']]" :key="i">
            <t-divider v-if="i" layout="vertical" />
            <div class="quick-filter-group">
              <span v-for="label in group" :key="label" class="filter-icon-option">
                <t-button theme="primary" variant="text" aria-pressed="true">{{ label }}</t-button>
              </span>
            </div>
          </template>
        </div>
      </div>
    </div>
    <main class="platform-width platform-body">
      <ProductGrid :key="variant" :products="products" :variant="variant" />
    </main>
  </div>
</template>
