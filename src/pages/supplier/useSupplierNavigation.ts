import { computed } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { hasMenuPermission, supplierListPage, supplierTypePage } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';

interface SupplierFilters {
  name: string;
  supplyTypeId: number | '';
  status: string;
}

interface ListPosition {
  searchForm: SupplierFilters;
  appliedSearchForm: SupplierFilters;
  pagination: { current: number; pageSize: number };
}

// 只在两个页面直接往返时传递列表位置，原页面仍按原流程加载最新记录。
export function useSupplierNavigation(list?: ListPosition) {
  const router = useRouter();
  const route = useRoute();
  const target = list ? supplierTypePage : supplierListPage;
  const visible = computed(() => hasMenuPermission(getLoginUser(), target.permissionPrefix));
  const saved = route.meta.supplierListPosition as ListPosition | undefined;
  if (list && saved) {
    Object.assign(list.searchForm, saved.searchForm);
    Object.assign(list.appliedSearchForm, saved.appliedSearchForm);
    Object.assign(list.pagination, saved.pagination);
  }

  onBeforeRouteLeave((to) => {
    if (to.path !== target.path || !visible.value) return;
    to.meta.supplierListPosition = list
      ? {
          searchForm: { ...list.searchForm },
          appliedSearchForm: { ...list.appliedSearchForm },
          pagination: { ...list.pagination },
        }
      : saved;
  });

  function navigate() {
    if (!visible.value) return;
    if (list) return router.push(target.path);
    if (saved && router.options.history.state.back === target.path) return router.back();
    return router.replace(target.path);
  }

  return { visible, navigate };
}
