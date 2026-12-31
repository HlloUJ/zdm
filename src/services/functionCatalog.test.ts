import { describe, expect, it } from 'vitest';
import { adminMenuEntries } from './adminPermissions';

import {
  collectFunctionCatalogRows,
  filterFunctionCatalogByAudience,
  filterFunctionCatalogByPermissions,
  fullFunctionCatalog,
  getFunctionCatalogPermissionValues,
  normalizeFunctionCatalogPermissions,
  normalizeTerminalPermissions,
  terminalFunctionTrees,
  terminalTabs,
  withDefaultViewPermissions,
  type FunctionModule,
} from './functionCatalog';

it.each(['finished-stock-inventory', 'accessory-inventory'])('keeps independent %s permissions for both detail tabs', (module) => {
  const prefix = 'supply-chain.' + module;
  const inventory = terminalFunctionTrees['supply-chain'].flatMap(item => item.menus)
    .flatMap(item => item.pages).find(page => page.value === prefix);
  expect(inventory?.actions.map(action => action.value)).toEqual(
    ['view', 'detail', 'inbound', 'outbound', 'transfer', 'count', 'purchase-change', 'orders', 'history'].map(key => prefix + '.' + key),
  );
});

const catalogFixture: FunctionModule[] = [
  {
    label: '示例模块',
    value: 'example',
    menus: [
      {
        label: '示例菜单',
        value: 'example.menu',
        direct: false,
        pages: [
          {
            label: '示例页面',
            value: 'example.page',
            actions: [],
            tabs: [
              {
                label: 'Tab A',
                value: 'example.page.tab-a',
                actions: [{ label: '查询', value: 'example.page.tab-a.query' }],
              },
              {
                label: 'Tab B',
                value: 'example.page.tab-b',
                actions: [{ label: '编辑', value: 'example.page.tab-b.edit' }],
              },
            ],
          },
        ],
      },
    ],
  },
];

describe('full function catalog', () => {
  it('groups supply base data without sharing grants between crafts and slab pages', () => {
    const catalog = terminalFunctionTrees['supply-chain'];
    const menus = catalog.find((module) => module.value === 'supply-chain.products')!.menus;
    expect(menus.map((menu) => menu.label)).toEqual(['成品现货管理', '配件管理', '大板管理', '基础数据管理']);
    const prefix = 'supply-chain.product-data-center.';
    const pages = menus[3].pages;
    const expected = [
      ['finished-stock-craft', '工艺管理', '成品现货工艺管理页'],
      ['slab-variety', '品种管理', '品种管理页'],
      ['slab-origin', '产地管理', '产地管理页'],
      ['slab-texture', '纹理管理', '纹理管理页', 'manage-aliases'],
      ['slab-color', '色系管理', '色系管理页', 'manage-categories'],
      ['slab-grade', '等级管理', '等级管理页', 'sort'],
    ];
    expect(pages).toHaveLength(expected.length);
    expected.forEach(([key, thirdMenuLabel, label, extra], index) => {
      const value = prefix + key;
      const actions = ['view', 'create', ...(extra ? [extra] : []), 'edit', 'toggle-status', 'delete'];
      expect(pages[index]).toMatchObject({ value, thirdMenuLabel, label, tabs: [] });
      expect(pages[index].actions.map((action) => action.value)).toEqual(actions.map((action) => value + '.' + action));
      expect(normalizeTerminalPermissions('supply-chain', [value + '.edit'])).toEqual([value + '.view', value + '.edit']);
    });
  });

  it('uses six level actions and a single pair of guide permissions for all commodities', () => {
    const level = 'admin.tenant.store-level-management';
    const guide = 'supply-chain.product-pricing.guide-price-setting';
    const values = getFunctionCatalogPermissionValues(fullFunctionCatalog);
    const normalize = (permissions: string[]) => normalizeFunctionCatalogPermissions(fullFunctionCatalog, permissions);
    expect(values.filter((v) => v.startsWith(level + '.')).sort())
      .toEqual(['create', 'delete', 'edit', 'sort', 'toggle-status', 'view'].map((key) => level + '.' + key));
    expect(values.filter((v) => v.startsWith(guide + '.')).sort()).toEqual([guide + '.save', guide + '.view']);
    for (const action of ['edit', 'sort', 'toggle-status']) {
      expect(normalize([level + '.' + action]).sort()).toEqual([level + '.' + action, level + '.view']);
    }
    expect(normalize([guide + '.save']).sort()).toEqual([guide + '.save', guide + '.view']);
    const old = (type: string) => ['view', 'edit', 'guide-price.edit'].map((action) => 'admin.product-data-center.markup-configuration.' + type + '.' + action);
    const partial = [level + '.edit', ...old('finished'), ...old('slab')];
    expect(normalize(partial)).toEqual([]);
    expect(normalize([...partial, ...old('accessory')]).sort())
      .toEqual([level + '.edit', level + '.view']);
  });

  it('registers the actual customer operations and retires only standalone assignment', () => {
    const prefix = 'store.customer-management';
    const module = terminalFunctionTrees.store.find((entry) => entry.value === prefix)!;
    expect(module.menus[0].direct).toBe(true);
    const page = module.menus[0].pages[0];
    expect(page.actions).toEqual([]);
    expect(page.tabs.map((tab) => tab.label)).toEqual(['日常客户', '归档客户']);
    const codes = [
      ['view', 'create', 'batch-assign', 'detail', 'followup', 'edit', 'archive'],
      ['view', 'batch-assign', 'detail', 'followup', 'edit', 'restore', 'purge'],
    ];
    page.tabs.forEach((tab, index) =>
      expect(tab.actions.map((action) => action.value)).toEqual(codes[index].map((code) => `${tab.value}.${code}`)),
    );
    expect(getFunctionCatalogPermissionValues([module])).toHaveLength(14);
    expect(
      normalizeFunctionCatalogPermissions([module], [`${prefix}.daily.assign`, `${prefix}.archived.assign`]),
    ).toEqual([]);
    const bulk = normalizeFunctionCatalogPermissions([module], [`${prefix}.daily.batch-assign`]);
    expect(bulk).toContain(`${prefix}.daily.batch-assign`);
    expect(bulk).toContain(`${prefix}.daily.view`);
    expect(bulk).not.toContain(`${prefix}.daily.edit`);
  });

  it('registers two independent store category tabs with scoped maintenance actions', () => {
    const prefix = 'admin.tenant.store-category-management';
    const module = terminalFunctionTrees.store.find((entry) => entry.value === prefix)!;
    const page = module.menus[0].pages[0];
    expect(page.actions).toEqual([]);
    expect(page.tabs.map((tab) => [tab.label, tab.value])).toEqual([
      ['成品现货分类', `${prefix}.finished`],
      ['配件分类', `${prefix}.accessory`],
    ]);
    for (const tab of page.tabs) {
      expect(tab.actions.map((action) => action.value)).toEqual(
        ['view', 'create-root', 'create-child', 'edit', 'sort', 'toggle-status', 'delete'].map(
          (action) => `${tab.value}.${action}`,
        ),
      );
    }
    expect(getFunctionCatalogPermissionValues([module])).toHaveLength(14);
  });

  it('uses the external supplier name for the shared menu and every eligible terminal', () => {
    const value = 'admin.supplier-management';
    const label = '外部供应商管理';
    expect(adminMenuEntries).toContainEqual(expect.objectContaining({
      path: '/supplier-management', permissionPrefix: value, label,
    }));
    for (const terminal of ['supply-chain', 'store', 'supplier'] as const) {
      const module = terminalFunctionTrees[terminal].find(item => item.value === value);
      expect(module).toMatchObject({ label, menus: [{ direct: true, pages: [{ value, label: '外部供应商管理页' }] }] });
    }
  });

  it('keeps platform, supplier and store capabilities in their respective audiences', () => {
    expect(fullFunctionCatalog.map((module) => module.value)).toEqual([
      'admin.tenant',
      'store.products',
      'store.customer-management',
      'store.order-management',
      'store.price-configuration',
      'admin.product-data-center',
      'supply-chain.products',
      'supply-chain.purchasing',
      'supply-chain.product-pricing',
      'supply-chain.inventory',
      'supply-chain.warehouse-management',
      'admin.supplier-management',
      'admin.tenant.store-category-management',
      'admin.permission-management',
    ]);
    expect(terminalFunctionTrees.store.map((module) => module.value)).toEqual([
      'store.products',
      'store.customer-management',
      'store.order-management',
      'store.price-configuration',
      'admin.supplier-management',
      'admin.tenant.store-category-management',
      'admin.permission-management',
    ]);
    expect(terminalFunctionTrees.supplier.map((module) => module.value)).toEqual([
      'admin.supplier-management',
      'admin.tenant.store-category-management',
      'admin.permission-management',
    ]);
    const operations = getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience('admin'));
    const source = getFunctionCatalogPermissionValues(terminalFunctionTrees['supply-chain']);
    expect(operations).not.toContain('supply-chain.product-pricing.guide-price-setting.save');
    expect(source).toContain('supply-chain.product-pricing.guide-price-setting.save');
    expect(operations).not.toContain('admin.supplier-management.view');
    expect(source).toContain('admin.supplier-management.create');
    expect(source).toContain('supply-chain.supplier-supply-type-management.manage');
    for (const module of ['finished-stock-management', 'accessory-management', 'slab-management']) {
      const sourcePage = terminalFunctionTrees['supply-chain']
        .flatMap((m) => m.menus)
        .flatMap((m) => m.pages)
        .find((p) => p.value === `supply-chain.${module}`)!;
      expect(sourcePage.tabs.map((tab) => tab.label)).toEqual(['全部', '仓库中', '已上架', '已售完', '回收站']);
      expect(sourcePage.tabs.slice(1).map((tab) => tab.actions.map((action) => action.label))).toEqual([
        ['查看', '上架', '编辑', '删除'],
        ['查看', '下架', '编辑', '删除'],
        module === 'slab-management' ? ['查看', '详情'] : ['查看', '编辑', '放回仓库', '上架'],
        ['查看', '清空回收站', '详情', '放回仓库', '彻底删除'],
      ]);
      expect(source).toContain(`supply-chain.${module}.publish`);
      expect(source).toContain(`supply-chain.${module}.warehouse.shelf`);
      expect(source).toContain(`supply-chain.${module}.selling.off-shelf`);
      expect(source).not.toContain(`supply-chain.${module}.off-shelf.restore`);
      expect(source).toContain(`supply-chain.${module}.selling.delete`);
      for (const action of ['edit', 'restore', 'shelf']) {
        expect(source.includes(`supply-chain.${module}.sold-out.${action}`)).toBe(module !== 'slab-management');
      }
      expect(source).not.toContain(`supply-chain.${module}.sold-out.delete`);
      for (const scope of ['warehouse', 'selling']) {
        expect(source).toContain(`supply-chain.${module}.${scope}.edit`);
        expect(operations).not.toContain(`admin.${module}.${scope}.edit`);
        expect(operations.includes(`admin.${module}.${scope}.detail`)).toBe(scope === 'selling');
      }
      for (const scope of ['sold-out', 'recycle']) {
        expect(source.includes(`supply-chain.${module}.${scope}.detail`)).toBe(
          module === 'slab-management' || scope === 'recycle',
        );
        expect(operations).not.toContain(`admin.${module}.${scope}.detail`);
      }
      expect(source.some((value) => value.startsWith(`supply-chain.${module}.`) && value.endsWith('.price'))).toBe(
        false,
      );
      expect(operations).not.toContain(`admin.${module}.warehouse.publish`);
      expect(normalizeTerminalPermissions('supply-chain', [`admin.${module}.warehouse.price`])).toEqual([]);
    }
  });

  it('preserves assigned product grants while filtering the shared product group', () => {
    const products = terminalFunctionTrees.store.find((module) => module.value === 'store.products')!;
    const grants = getFunctionCatalogPermissionValues([products]);
    expect(new Set(grants).size).toBe(grants.length);
    expect(normalizeTerminalPermissions('store', grants)).toEqual(grants);
    expect(grants.every((value) => /^store\.(finished-stock-management|accessory-management|service-management|bundle-management)\./.test(value))).toBe(
      true,
    );
    expect(collectFunctionCatalogRows(products).map((row) => row.menuLabel)).toEqual([
      ...Array(6).fill('成品现货管理'),
      ...Array(6).fill('配件管理'),
      '服务管理',
      '组合套装管理',
    ]);
    for (const scope of ['finished-stock-management', 'accessory-management']) {
      const assigned = [`store.${scope}.warehouse.view`, `store.${scope}.warehouse.edit`];
      expect(normalizeTerminalPermissions('store', assigned)).toEqual(assigned);
      const filtered = filterFunctionCatalogByPermissions(terminalFunctionTrees.store, assigned);
      expect(filtered.map((module) => module.value)).toEqual(['store.products']);
      expect(filtered[0].menus.map((menu) => menu.value)).toEqual([`store.${scope}.menu`]);
      expect(getFunctionCatalogPermissionValues(filtered)).toEqual(assigned);
    }
    expect(filterFunctionCatalogByPermissions([products], [])).toEqual([]);
  });

  it('assigns store products as secondary menus with four tabs and separate role pricing', () => {
    const stock = terminalFunctionTrees.store.find((module) => module.value === 'store.products')!;
    expect(stock.label).toBe('商品管理');
    expect(stock.menus.map((menu) => [menu.label, menu.value, menu.direct])).toEqual([
      ['成品现货管理', 'store.finished-stock-management.menu', false],
      ['配件管理', 'store.accessory-management.menu', false],
      ['服务管理', 'store.service-management.menu', false],
      ['组合套装管理', 'store.bundle-management.menu', false],
    ]);
    expect(stock.menus[0].direct).toBe(false);
    expect(stock.menus[0].pages[0].tabs.map((tab) => tab.label)).toEqual([
      '全部',
      '仓库中',
      '已上架',
      '已售完',
      '回收站',
    ]);
    const storeValues = getFunctionCatalogPermissionValues(terminalFunctionTrees.store);
    expect(storeValues).toContain('store.finished-stock-management.select');
    expect(stock.menus[0].pages[0].tabs.slice(1, 3).map((tab) => tab.actions.map((action) => action.label))).toEqual([
      ['查看', '上架', '编辑', '批量设置分类', '删除'],
      ['查看', '下架', '编辑', '批量设置分类', '删除'],
    ]);
    expect(storeValues).toContain('store.finished-stock-management.selling.off-shelf');
    expect(storeValues).toContain('store.finished-stock-management.selling.delete');
    expect(stock.menus[0].pages[0].actions.map((action) => action.label)).toEqual(['选品中心', '操作日志']);
    expect(storeValues).not.toContain('store.finished-stock-management.unavailable.purge');
    const pricing = terminalFunctionTrees.store.find((module) => module.value === 'store.price-configuration')!;
    expect(pricing.menus[0].direct).toBe(true);
    expect(pricing.menus[0].pages[0].actions).toEqual([]);
    expect(pricing.menus[0].pages[0].tabs.map((tab) => [tab.parentLabel, tab.label, tab.value])).toEqual([
      ['价格系数', '成品现货', 'store.price-configuration.price.finished'],
      ['价格系数', '配件', 'store.price-configuration.price.accessory'],
      ['折扣系数', '成品现货', 'store.price-configuration.discount.finished'],
      ['折扣系数', '配件', 'store.price-configuration.discount.accessory'],
    ]);
    for (const tab of pricing.menus[0].pages[0].tabs) {
      expect(tab.actions).toEqual([
        { label: '查看', value: `${tab.value}.view` },
        ...(tab.value.includes('.discount.') ? [{ label: '新增', value: `${tab.value}.create` }] : []),
        ...(!tab.value.includes('.discount.') ? [{ label: '设置价格系数', value: `${tab.value}.batch-set` }] : []),
        ...(tab.value.includes('.discount.')
          ? [
              { label: '编辑', value: `${tab.value}.edit` },
              { label: '停用/启用', value: `${tab.value}.toggle-status` },
              { label: '删除', value: `${tab.value}.delete` },
            ]
          : []),
      ]);
    }
    expect(getFunctionCatalogPermissionValues([pricing])).toHaveLength(14);
    for (const scope of ['finished', 'accessory']) {
      expect(normalizeTerminalPermissions('store', [`store.price-configuration.discount.${scope}.batch-set`])).toEqual(
        [],
      );
    }
    expect(storeValues).not.toContain('store.price-configuration.view');
    for (const audience of ['admin', 'supplier', 'supply-chain'] as const) {
      const values = getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience(audience));
      expect(values.some((value) => value.startsWith('store.'))).toBe(false);
    }
  });

  it('publishes supply-chain staff management without platform or store access', () => {
    const pages = terminalFunctionTrees['supply-chain'].flatMap((m) => m.menus).flatMap((m) => m.pages);
    for (const [key, labels] of Object.entries({
      'employee-management': ['查看', '邀请员工', '编辑', '角色', '停用/启用', '删除'],
      'role-management': ['查看', '新增', '编辑', '权限', '删除'],
    })) {
      const prefix = `admin.permission-management.${key}`;
      const page = pages.find((p) => p.value === prefix)!;
      const actions = key === 'role-management' ? page.actions : page.tabs[0].actions;
      expect(page.tabs).toHaveLength(key === 'role-management' ? 0 : 1);
      expect(actions.map((a) => a.label)).toEqual(labels);
      expect(actions.every((a) => a.value.startsWith(`${prefix}.supply-chain.`))).toBe(true);
      expect(normalizeTerminalPermissions('supply-chain', [`${prefix}.view`])).toEqual([]);
      for (const terminal of ['store', 'supplier'] as const) {
        expect(normalizeTerminalPermissions(terminal, [`${prefix}.supply-chain.view`])).toEqual([]);
      }
    }
  });

  it('limits platform supply-chain administration to administrator account management', () => {
    const pages = filterFunctionCatalogByAudience('admin')
      .flatMap((m) => m.menus)
      .flatMap((m) => m.pages);
    const roles = pages.find((p) => p.value === 'admin.permission-management.role-management')!;
    expect(roles.tabs).toEqual([]);
    expect(roles.actions.map((a) => a.label)).toEqual(['查看', '新增', '编辑', '权限', '删除']);
    expect(roles.actions.every((a) => !a.value.includes('.supply-chain'))).toBe(true);
    const employees = pages.find((p) => p.value === 'admin.permission-management.employee-management')!;
    const supplyTab = employees.tabs.find((t) => t.value.endsWith('.supply-chain'))!;
    expect(supplyTab.actions.map((a) => a.label)).toEqual(['查看', '邀请员工', '编辑', '停用/启用', '删除']);
    expect(
      normalizeFunctionCatalogPermissions(filterFunctionCatalogByAudience('admin'), [
        'admin.permission-management.role-management.supply-chain.view',
        'admin.permission-management.employee-management.supply-chain.permission',
      ]),
    ).toEqual([]);
  });

  it('keeps the shared supply type dictionary configuration on the supply chain only', () => {
    const action = 'supply-chain.supplier-supply-type-management.manage';
    expect(fullFunctionCatalog.some((m) => m.value === 'supply-chain.supplier-supply-type-management')).toBe(false);
    expect(getFunctionCatalogPermissionValues(fullFunctionCatalog).filter((value) =>
      value.startsWith('supply-chain.supplier-supply-type-management.'))).toEqual([action]);
    expect(getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience('admin'))).not.toContain(action);
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees['supply-chain'])).toContain(action);
    for (const terminal of ['store', 'supplier'] as const) {
      expect(getFunctionCatalogPermissionValues(terminalFunctionTrees[terminal])).not.toContain(action);
      expect(normalizeTerminalPermissions(terminal, [action])).toEqual([]);
    }
  });

  it('keeps terminal names and accepts only permissions present in the published catalog', () => {
    expect(terminalTabs).toEqual([
      { label: '城市合伙人门店管理后台', value: 'store' },
      { label: '大板供应商门店管理后台', value: 'supplier' },
      { label: '供应链协同系统', value: 'supply-chain' },
    ]);
    expect(
      normalizeTerminalPermissions('store', [
        'admin.tenant.store-category-management.finished.create-root',
        'store.goods.finished-stock.查询',
        'admin.permission-management.employee-management.query',
        'admin.permission-management.employee-management.reset',
        'admin.permission-management.employee-management.permission',
      ]),
    ).toEqual([
      'admin.tenant.store-category-management.finished.view',
      'admin.tenant.store-category-management.finished.create-root',
      'admin.permission-management.employee-management.view',
      'admin.permission-management.employee-management.permission',
    ]);
    expect(normalizeTerminalPermissions('supplier', ['admin.slab-management.warehouse.view-price'])).toEqual([]);
  });

  it('keeps production audience filters available and limits store roles to terminal grants', () => {
    const operationValues = getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience('admin'));
    expect(operationValues).toContain('admin.slab-management.selling.view');
    expect(operationValues).not.toContain('admin.slab-management.warehouse.view');
    expect(operationValues).not.toContain('admin.slab-management.off-shelf.detail');
    expect(operationValues).not.toContain('admin.slab-management.recycle.detail');
    expect(operationValues).toContain('admin.tenant.tenant-management.unarchived.view');
    expect(operationValues).toContain('admin.tenant.store-level-management.view');
    expect(operationValues).not.toContain('supply-chain.product-pricing.guide-price-setting.view');
    expect(operationValues).not.toContain('admin.tenant.store-category-management.finished.view');

    expect(getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience('store'))).not.toContain(
      'supply-chain.product-pricing.guide-price-setting.view',
    );
    expect(getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience('supplier'))).not.toContain(
      'supply-chain.product-pricing.guide-price-setting.view',
    );
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.store)).not.toContain(
      'supply-chain.product-pricing.guide-price-setting.view',
    );
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.supplier)).not.toContain(
      'supply-chain.product-pricing.guide-price-setting.view',
    );
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.store)).not.toContain(
      'admin.slab-management.warehouse.view',
    );
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.store)).not.toContain(
      'admin.slab-management.off-shelf.detail',
    );
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.supplier)).not.toContain(
      'admin.slab-management.recycle.price',
    );

    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.store)).not.toContain(
      'admin.tenant.store-level-management.view',
    );
    expect(getFunctionCatalogPermissionValues(terminalFunctionTrees.supplier)).toContain(
      'admin.tenant.store-category-management.finished.view',
    );

    const storeRoleCatalog = filterFunctionCatalogByPermissions(terminalFunctionTrees.store, [
      'admin.tenant.store-category-management.finished.create-root',
    ]);
    expect(getFunctionCatalogPermissionValues(storeRoleCatalog)).toEqual([
      'admin.tenant.store-category-management.finished.view',
      'admin.tenant.store-category-management.finished.create-root',
    ]);
  });

  it('keeps legacy category enable and disable grants as one toggle-status permission', () => {
    expect(
      normalizeTerminalPermissions('store', [
        'admin.tenant.store-category-management.disable',
        'admin.product-data-center.category.finished.enable',
        'admin.product-data-center.category.accessory.disable',
      ]),
    ).toEqual([]);
  });

  it('maps legacy store grants to both tab views but never grants permanent delete implicitly', () => {
    expect(
      normalizeFunctionCatalogPermissions(fullFunctionCatalog, [
        'admin.tenant.tenant-store-management.view',
        'admin.tenant.tenant-store-management.edit',
        'admin.tenant.tenant-store-management.delete',
      ]),
    ).toEqual([
      'admin.tenant.tenant-store-management.operating.view',
      'admin.tenant.tenant-store-management.operating.edit',
      'admin.tenant.tenant-store-management.operating.archive',
      'admin.tenant.tenant-store-management.archived.view',
    ]);
  });

  it('drops the removed legacy store toggle-status permission', () => {
    expect(
      normalizeFunctionCatalogPermissions(fullFunctionCatalog, [
        'admin.tenant.tenant-store-management.toggle-status',
        'admin.tenant.tenant-store-management.operating.toggle-status',
      ]),
    ).toEqual([]);
  });

  it('maps legacy tenant grants to the matching lifecycle tabs and operations', () => {
    expect(
      normalizeFunctionCatalogPermissions(fullFunctionCatalog, [
        'admin.tenant.tenant-management.view',
        'admin.tenant.tenant-management.toggle-status',
        'admin.tenant.tenant-management.delete',
      ]),
    ).toEqual([
      'admin.tenant.tenant-management.unarchived.view',
      'admin.tenant.tenant-management.unarchived.archive',
      'admin.tenant.tenant-management.archived.view',
      'admin.tenant.tenant-management.archived.restore',
      'admin.tenant.tenant-management.archived.delete',
    ]);
  });

  it('generates view permissions and enforces operation dependencies for every future page or tab', () => {
    const normalizedFixture = withDefaultViewPermissions(catalogFixture);

    expect(getFunctionCatalogPermissionValues(normalizedFixture)).toEqual([
      'example.page.tab-a.view',
      'example.page.tab-b.view',
      'example.page.tab-b.edit',
    ]);
    expect(normalizeFunctionCatalogPermissions(normalizedFixture, ['example.page.tab-b.edit'])).toEqual([
      'example.page.tab-b.view',
      'example.page.tab-b.edit',
    ]);
    expect(
      normalizeFunctionCatalogPermissions(normalizedFixture, ['example.page.tab-a.query', 'example.page.tab-a.reset']),
    ).toEqual(['example.page.tab-a.view']);
    expect(collectFunctionCatalogRows(normalizedFixture[0])).toEqual([
      expect.objectContaining({
        menuLabel: '示例菜单',
        showMenu: true,
        menuRowspan: 2,
        pageLabel: '示例页面',
        showPage: true,
        pageRowspan: 2,
        tabLabels: ['Tab A'],
      }),
      expect.objectContaining({
        menuLabel: '示例菜单',
        showMenu: false,
        menuRowspan: 2,
        pageLabel: '示例页面',
        showPage: false,
        pageRowspan: 2,
        tabLabels: ['Tab B'],
      }),
    ]);
  });
});

describe('operations product catalog contract', () => {
  it.each(['finished-stock', 'accessory', 'slab'])('exposes only the listed %s page and independent log', (kind) => {
    const prefix = `admin.${kind}-management`;
    const page = fullFunctionCatalog.flatMap((m) => m.menus)
      .find((m) => m.value === prefix + '.menu')!.pages[0];
    expect(page.tabs).toEqual([]);
    expect(page.actions).toEqual([
      { label: '查看', value: prefix + '.selling.view' },
      { label: '详情', value: prefix + '.selling.detail' },
      { label: '下架', value: prefix + '.selling.off-shelf' },
      { label: '操作日志', value: prefix + '.operation-log.view' },
    ]);
    const values = page.actions.map(a => a.value);
    const grants = (...actions: string[]) => normalizeFunctionCatalogPermissions(
      fullFunctionCatalog, actions.map(a => prefix + '.' + a),
    );
    expect(grants('warehouse.view', 'all.view', 'sold-out.detail', 'selling.edit', 'recycle.purge')).toEqual([]);
    expect(grants('selling.view')).toEqual([values[0]]);
    expect(grants('view')).toEqual([values[0]]);
    expect(grants('selling.detail')).toEqual(values.slice(0, 2));
    expect(grants('selling.batch-off-shelf')).toEqual([values[0], values[2]]);
    expect(grants('operation-log.view')).toEqual([values[3]]);
    for (const audience of ['admin', 'store', 'supplier', 'supply-chain'] as const) {
      const actual = getFunctionCatalogPermissionValues(filterFunctionCatalogByAudience(audience))
        .filter(value => value.startsWith(prefix + '.'));
      expect(actual).toEqual(audience === 'admin' ? values : []);
    }
  });
});

describe('supplier supply type catalog', () => {
  const prefix = 'supply-chain.supplier-supply-type-management';
  const manage = `${prefix}.manage`;
  const view = 'admin.supplier-management.view';

  it('places one supply type permission immediately after create on the supplier row', () => {
    const module = terminalFunctionTrees['supply-chain'].find((item) => item.value === 'admin.supplier-management');
    expect(collectFunctionCatalogRows(module)).toHaveLength(1);
    expect(module?.menus[0].direct).toBe(true);
    expect(module?.menus[0].pages[0].tabs).toEqual([]);
    expect(module?.menus[0].pages[0].actions).toEqual([
      { label: '查看', value: view },
      { label: '新增', value: 'admin.supplier-management.create' },
      { label: '供货类型管理', value: manage },
      { label: '编辑', value: 'admin.supplier-management.edit' },
      { label: '停用/启用', value: 'admin.supplier-management.toggle-status' },
      { label: '删除', value: 'admin.supplier-management.delete' },
    ]);
  });

  it('maps complete legacy grants only and preserves the existing supplier scope', () => {
    const legacy = ['view', 'create', 'edit', 'toggle-status', 'delete'].map((key) => `${prefix}.${key}`);
    expect(normalizeTerminalPermissions('supply-chain', [view, ...legacy])).toEqual([view, manage]);
    expect(normalizeFunctionCatalogPermissions(fullFunctionCatalog, legacy)).toEqual([manage]);
    expect(normalizeFunctionCatalogPermissions(fullFunctionCatalog, [manage])).toEqual([manage]);
    for (const missing of legacy.slice(1)) {
      expect(normalizeTerminalPermissions('supply-chain', [view, ...legacy.filter((p) => p !== missing)])).toEqual([view]);
    }
  });
});

describe('category sorting permissions', () => {
  it('registers sorting for both category and template scopes and removes movement actions', () => {
    const values = getFunctionCatalogPermissionValues(fullFunctionCatalog);
    for (const scope of ['finished', 'accessory']) {
      const prefix = `admin.product-data-center.category.${scope}`;
      expect(values).toContain(`${prefix}.sort`);
      expect(values).not.toContain(`${prefix}.move-up`);
      expect(values).not.toContain(`${prefix}.move-down`);
      expect(values).toContain(`admin.product-data-center.category-attribute-template.${scope}.attributes.sort`);
      expect(
        normalizeFunctionCatalogPermissions(fullFunctionCatalog, [`${prefix}.move-up`, `${prefix}.move-down`]),
      ).toEqual([`${prefix}.view`, `${prefix}.sort`]);
    }
    expect(values).not.toContain('admin.tenant.store-category-management.move-up');
    expect(values).not.toContain('admin.tenant.store-category-management.move-down');
    for (const scope of ['finished', 'accessory'])
      expect(values).toContain(`admin.tenant.store-category-management.${scope}.sort`);
  });
});

describe('slab operations details', () => {
  it('registers oversight details and withdrawal without expanding terminal grants', () => {
    const page = fullFunctionCatalog
      .flatMap((module) => module.menus)
      .flatMap((menu) => menu.pages)
      .find((item) => item.value === 'admin.slab-management')!;
    expect(page.tabs).toEqual([]);
    expect(page.actions.map((action) => action.label)).toEqual(['查看', '详情', '下架', '操作日志']);
    for (const terminal of Object.values(terminalFunctionTrees)) {
      expect(
        getFunctionCatalogPermissionValues(terminal).filter((value) => value.startsWith('admin.slab-management.')),
      ).toEqual([]);
    }
  });
});

describe('terminal allocation is not assignable', () => {
  it('omits the exclusive entry and rejects legacy grants', () => {
    const prefix = 'admin.permission-management.terminal-function-allocation';
    expect(
      fullFunctionCatalog
        .flatMap((m) => m.menus)
        .flatMap((m) => m.pages)
        .some((p) => p.value === prefix),
    ).toBe(false);
    expect(normalizeFunctionCatalogPermissions(fullFunctionCatalog, [`${prefix}.view`, `${prefix}.save`])).toEqual([]);
  });
});
