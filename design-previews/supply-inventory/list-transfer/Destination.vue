<script setup lang="ts">
import { Cascader as TCascader } from 'tdesign-vue-next'
import { ArrowRightIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { chinaRegionKeys, chinaRegionOptions } from '@/utils/chinaRegions'
import { controlPlaceholder } from '@/utils/controlPlaceholder'
import OrganisationSelect from '../receipt/OrganisationSelect.vue'
import { places } from '../receipt/locations'
import { useBatch } from './draft'

defineProps<{ vertical?: boolean }>()
const b = useBatch()
const { draft } = b
function error(field: 'place' | 'site' | 'regionCode' | 'street') {
  return b.attempted || b.conflict ? b.locationErrors[field] : ''
}
</script>

<template>
  <section class="move-target" :class="{ vertical }" aria-label="调入地点">
    <div class="move-dest-field" :data-problem="error('place') || undefined">
      <div class="move-caption required">调入地点</div>
      <div>
        <t-radio-group v-model="draft.place" aria-label="调入地点" data-place>
          <t-radio v-for="place of places" :key="place" :value="place">{{ place }}</t-radio>
        </t-radio-group>
        <div v-if="error('place')" class="error" role="alert">{{ error('place') }}</div>
      </div>
    </div>
    <div class="move-dest-field" :data-problem="error('site') || undefined">
      <div class="move-caption required">详细位置</div>
      <div>
        <div class="move-pickers">
          <OrganisationSelect v-if="b.partner" v-model="draft.organisation" title="存放单位" data-organisation/>
          <t-select :key="draft.place + draft.organisation" v-model="draft.site"
            filterable clearable data-site aria-label="详细位置" :options="b.choices"
            :disabled="!draft.place || (b.partner && !b.custodian)" :status="error('site') ? 'error' : undefined"
            :placeholder="draft.place ? controlPlaceholder(b.siteTitle, 'select') : '请先选择调入地点'"/>
        </div>
        <div v-if="error('site')" class="error" role="alert">{{ error('site') }}</div>
        <div v-if="b.address" class="site-address" data-address><LocationIcon/><span>{{ b.address }}</span></div>
      </div>
    </div>
    <template v-if="b.manual">
      <div class="move-dest-field" :data-problem="error('regionCode') || undefined">
        <div class="move-caption required">省市区</div>
        <div>
          <TCascader v-model="draft.regionCode" filterable clearable data-region :options="chinaRegionOptions"
            :keys="chinaRegionKeys" placeholder="请选择省市区" :status="error('regionCode') ? 'error' : undefined"/>
          <div v-if="error('regionCode')" class="error" role="alert">{{ error('regionCode') }}</div>
        </div>
      </div>
      <div class="move-dest-field" :data-problem="error('street') || undefined">
        <div class="move-caption required">详细地址</div>
        <div data-street>
          <t-input v-model="draft.street" clearable :maxlength="200" placeholder="请输入详细地址"
            :status="error('street') ? 'error' : undefined"/>
          <div v-if="error('street')" class="error" role="alert">{{ error('street') }}</div>
        </div>
      </div>
    </template>
    <div v-if="vertical && b.target && b.total && !b.excess && !b.conflict" class="move-balance">
      调入前后库存 <span>{{ b.targetStock }} <ArrowRightIcon/> <b>{{ b.targetStock + b.total }}</b> {{ b.product.unit }}</span>
    </div>
  </section>
</template>
