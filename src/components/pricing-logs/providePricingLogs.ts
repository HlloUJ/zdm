import { computed, defineAsyncComponent, defineComponent, h, provide, type Component } from 'vue';
import { listToolbarAction } from '@/components/foundation/listToolbarAction';
import { hasMenuPermission, hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import { catalogPricingLogs, pricingModules, type PricingResource } from '@/services/catalogPricingLogs';

const PricingLogs = defineAsyncComponent(() => import('./PricingLogs.vue'));

// Only pricing routes opt in. Product management shares these pages but never gets this action.
export function withPricingLogs(page: Component, resource: PricingResource) {
  return defineComponent({
    name: 'CatalogPricingPage',
    setup() {
      const { prefix, title } = pricingModules[resource];
      const api = catalogPricingLogs(resource);
      const entry = () => h(PricingLogs, { title, slab: resource === 'slabs', api });
      provide(listToolbarAction, computed(() => {
        const user = getLoginUser();
        return hasMenuPermission(user, prefix) && hasPermission(user, prefix + '.operation-log.view')
          ? entry : undefined;
      }));
      return () => h(page);
    },
  });
}
