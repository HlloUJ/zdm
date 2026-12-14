<script setup lang="ts">
import { ref, computed } from 'vue'
import { ShopIcon, ViewListIcon, LayersIcon, ModuleIcon, DeleteIcon, CartIcon } from 'tdesign-icons-vue-next'
import AdminPagination from '../../src/components/foundation/AdminPagination.vue'
import { products } from '../selection-grid/fixtures'

function version() { return /^#0[1-5]$/.test(location.hash) ? location.hash.slice(1) : '01' }
const variant = ref(version())
const tab = ref(0)
const limit = ref(10)
const excluded = ref<number[]>([])
const samples = [
  [products[3], products[1], products[0]],
  [...products.slice(4,9), { ...products[4], name:'哑黑梯形钢制桌腿（加宽款）', price:'560' },
    { ...products[6], name:'枪灰色X形桌腿（加高款）', price:'1,280' }]
]
const groups = computed(() => samples.map((items,i) => ({
  label: i ? '配件' : '成品现货',
  items: items.map(({name,price,imageUrl},n) => ({name,price,imageUrl,id:10*i+n})).filter(p => !excluded.value.includes(p.id))
})))
const active = computed(() => groups.value[tab.value].items)
const total = computed(() => groups.value.reduce((sum,g)=>sum+g.items.length,0))
const percent = computed(() => 100*groups.value[0].items.length/(total.value || 1))
const table = computed(() => ['01','03'].includes(variant.value))
window.addEventListener('hashchange', () => {
  variant.value = version()
  excluded.value = []
  tab.value = 0
  limit.value = 10
  window.scrollTo(0, 0)
})
</script>

<template>
  <div id="selection-center-app" class="selection-center-shell selection-center proof" data-view="basket" :data-v="variant">
    <header class="platform-header">
      <div class="platform-width header-content">
        <div class="identity"><span class="brand-symbol">装</span><span class="center-name">选品中心</span></div>
        <div class="header-tools">
          <span class="store"><ShopIcon />赵云的01号门店</span>
          <t-divider layout="vertical" />
          <t-button theme="default" variant="text">商品浏览</t-button>
          <t-badge :count="total" :offset="[5,0]">
            <t-button theme="primary"><template #icon><ViewListIcon /></template>选品清单</t-button>
          </t-badge>
        </div>
      </div>
    </header>
    <main class="platform-width sheet">
      <section class="inventory">
        <div class="switch">
          <t-radio-group v-model="tab" variant="primary-filled">
            <t-radio-button v-for="(g,i) in groups" :key="i" :value="i">{{ g.label }}（{{ g.items.length }}）</t-radio-button>
          </t-radio-group>
        </div>
        <div v-if="active.length" class="entries">
          <div v-if="table" class="fields"><span>商品信息</span><span>价格</span><span>操作</span></div>
          <article v-for="(p,index) in active" :key="p.id" class="entry">
            <span v-if="variant==='05'" class="ordinal">{{ String(index+1).padStart(2,'0') }}</span>
            <img class="photo" :src="p.imageUrl" :alt="p.name">
            <h3>{{ p.name }}</h3>
            <div class="amount" aria-label="价格">¥ {{ p.price }}</div>
            <div class="remove">
              <t-button v-if="variant==='04'" variant="outline" ghost size="small" @click.stop="excluded.push(p.id)">移除</t-button>
              <t-link v-else theme="danger" hover="color" @click.stop="excluded.push(p.id)">
                <template v-if="variant==='01' || variant==='02'" #prefix-icon><DeleteIcon /></template>移除
              </t-link>
            </div>
          </article>
        </div>
        <t-empty v-else description="尚未选择该类型商品" />
        <div v-if="active.length" class="pager selection-pagination admin-layout">
          <AdminPagination :total="active.length" :current="1" v-model:page-size="limit" />
        </div>
      </section>
      <aside class="receipt">
        <h2><CartIcon v-if="variant==='01' || variant==='03'" />本次选品</h2>
        <div class="tally">
          <svg v-if="variant==='04'" class="ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="46" />
            <circle cx="50" cy="50" r="46" pathLength="100" :stroke-dasharray="percent+' 100'" transform="rotate(-90 50 50)"/>
          </svg>
          <span>待加入商品</span><strong>{{ total }} <small>件</small></strong>
        </div>
        <div v-if="variant==='01'" class="meter" aria-hidden="true">
          <i v-for="g in groups" :key="g.label" :style="{flex:g.items.length}" />
        </div>
        <div class="counts">
          <div v-for="(g,i) in groups" :key="g.label" class="breakdown">
            <component v-if="['02','03','05'].includes(variant)" :is="i ? ModuleIcon : LayersIcon" />
            <i v-else aria-hidden="true" />
            <span>{{ g.label }}</span>
            <b>{{ g.items.length }} <small>件</small></b>
          </div>
        </div>
        <div class="submit">
          <p>加入门店后，商品将分别进入成品现货管理、配件管理的仓库。</p>
          <t-button block size="large" theme="primary" :disabled="!total">加入门店</t-button>
        </div>
      </aside>
    </main>
  </div>
</template>
