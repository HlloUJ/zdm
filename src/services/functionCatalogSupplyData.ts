import { inventoryLinks } from './supplyInventoryPages';
import { costLinks } from './purchaseCostPages';
import type { FunctionAction, FunctionModule } from './functionCatalog';

export const supplyChainProducts: FunctionModule = {
  label: '商品管理',
  value: 'supply-chain.products',
  audiences: ['supply-chain'],
  menus: [...(['finished-stock-management', 'accessory-management', 'slab-management'] as const).map((key): FunctionModule['menus'][number] => {
    const prefix = `supply-chain.${key}`;
    const actions = (tab: string, entries: [string, string][]): FunctionAction[] =>
      entries.map(([value, label]) => ({ label, value: `${prefix}.${tab}.${value}` }));
    return {
      value: `${prefix}.menu`,
      label: key === 'slab-management' ? '大板管理' : key === 'accessory-management' ? '配件管理' : '成品现货管理',
      direct: false,
      pages: [
        {
          label:
            key === 'slab-management' ? '大板管理页' : key === 'accessory-management' ? '配件管理页' : '成品现货管理页',
          value: prefix,
          audiences: ['supply-chain'],
          actions: [
            { label: '发布商品', value: `${prefix}.publish` },
            { label: '操作日志', value: `${prefix}.operation-log.view` },
          ],
          tabs: [
            {
              label: '仓库中',
              value: `${prefix}.warehouse`,
              actions: actions('warehouse', [
                ['shelf', '上架'],
                ['edit', '编辑'],
                ['delete', '删除'],
              ]),
            },
            {
              label: '已上架',
              value: `${prefix}.selling`,
              actions: actions('selling', [
                ['off-shelf', '下架'],
                ['edit', '编辑'],
                ['delete', '删除'],
              ]),
            },
            {
              label: '已售完',
              value: `${prefix}.sold-out`,
              actions: actions('sold-out', key === 'slab-management' ? [['detail', '详情']] : [
                ['edit', '编辑'],
                ['restore', '放回仓库'],
                ['shelf', '上架'],
              ]),
            },
            {
              label: '回收站',
              value: `${prefix}.recycle`,
              actions: actions('recycle', [
                ['clear', '清空回收站'],
                ['detail', '详情'],
                ['restore', '放回仓库'],
                ['purge', '彻底删除'],
              ]),
            },
          ],
        },
      ],
    };
  }),
      {
        label: '基础数据管理',
        value: 'supply-chain.product-data-center.slab-base-data.menu',
        direct: false,
        pages: [
          {
            label: '成品现货工艺管理页',
            thirdMenuLabel: '工艺管理',
            value: 'supply-chain.product-data-center.finished-stock-craft',
            actions: [
              { label: '新增', value: 'supply-chain.product-data-center.finished-stock-craft.create' },
              { label: '编辑', value: 'supply-chain.product-data-center.finished-stock-craft.edit' },
              { label: '停用/启用', value: 'supply-chain.product-data-center.finished-stock-craft.toggle-status' },
              { label: '删除', value: 'supply-chain.product-data-center.finished-stock-craft.delete' },
            ],
            tabs: [],
          },
          {
            label: '品种管理页',
            value: 'supply-chain.product-data-center.slab-variety',
            thirdMenuLabel: '品种管理',
            actions: [
              { label: '新增', value: 'supply-chain.product-data-center.slab-variety.create' },
              { label: '编辑', value: 'supply-chain.product-data-center.slab-variety.edit' },
              { label: '停用/启用', value: 'supply-chain.product-data-center.slab-variety.toggle-status' },
              { label: '删除', value: 'supply-chain.product-data-center.slab-variety.delete' },
            ],
            tabs: [],
          },
          {
            label: '产地管理页',
            value: 'supply-chain.product-data-center.slab-origin',
            thirdMenuLabel: '产地管理',
            actions: [
              { label: '新增', value: 'supply-chain.product-data-center.slab-origin.create' },
              { label: '编辑', value: 'supply-chain.product-data-center.slab-origin.edit' },
              { label: '停用/启用', value: 'supply-chain.product-data-center.slab-origin.toggle-status' },
              { label: '删除', value: 'supply-chain.product-data-center.slab-origin.delete' },
            ],
            tabs: [],
          },
          {
            label: '纹理管理页',
            value: 'supply-chain.product-data-center.slab-texture',
            thirdMenuLabel: '纹理管理',
            actions: [
              { label: '新增', value: 'supply-chain.product-data-center.slab-texture.create' },
              { label: '别名', value: 'supply-chain.product-data-center.slab-texture.manage-aliases' },
              { label: '编辑', value: 'supply-chain.product-data-center.slab-texture.edit' },
              { label: '停用/启用', value: 'supply-chain.product-data-center.slab-texture.toggle-status' },
              { label: '删除', value: 'supply-chain.product-data-center.slab-texture.delete' },
            ],
            tabs: [],
          },
          {
            label: '色系管理页',
            value: 'supply-chain.product-data-center.slab-color',
            thirdMenuLabel: '色系管理',
            actions: [
              { label: '新增', value: 'supply-chain.product-data-center.slab-color.create' },
              { label: '色系分类管理', value: 'supply-chain.product-data-center.slab-color.manage-categories' },
              { label: '编辑', value: 'supply-chain.product-data-center.slab-color.edit' },
              { label: '停用/启用', value: 'supply-chain.product-data-center.slab-color.toggle-status' },
              { label: '删除', value: 'supply-chain.product-data-center.slab-color.delete' },
            ],
            tabs: [],
          },
          {
            label: '等级管理页',
            value: 'supply-chain.product-data-center.slab-grade',
            thirdMenuLabel: '等级管理',
            actions: [
              { label: '新增', value: 'supply-chain.product-data-center.slab-grade.create' },
              { label: '排序', value: 'supply-chain.product-data-center.slab-grade.sort' },
              { label: '编辑', value: 'supply-chain.product-data-center.slab-grade.edit' },
              { label: '停用/启用', value: 'supply-chain.product-data-center.slab-grade.toggle-status' },
              { label: '删除', value: 'supply-chain.product-data-center.slab-grade.delete' },
            ],
            tabs: [],
          },
        ],
      },
  ],
};
export const supplyTypeModule: FunctionModule = {
  label: '供应商供货类型管理',
  value: 'supply-chain.supplier-supply-type-management',
  audiences: ['supply-chain'],
  menus: [
    {
      value: 'supply-chain.supplier-supply-type-management.menu',
      direct: true,
      pages: [
        {
          label: '供应商供货类型管理',
          value: 'supply-chain.supplier-supply-type-management',
          tabs: [],
          actions: [
            ['create', '新增'],
            ['edit', '编辑'],
            ['toggle-status', '停用/启用'],
            ['delete', '删除'],
          ].map(([action, label]) => ({ label, value: `supply-chain.supplier-supply-type-management.${action}` })),
        },
      ],
    },
  ],
};

export const purchasing: FunctionModule = {
  label: '采购管理',
  value: 'supply-chain.purchasing',
  audiences: ['supply-chain'],
  menus: [{
    label: '成本价管理',
    value: 'supply-chain.purchase-cost.menu',
    direct: false,
    pages: costLinks.map(({ label, permissionPrefix }) => ({
      label: label + '页', thirdMenuLabel: label, value: permissionPrefix,
      actions: [
        { label: '保存', value: permissionPrefix + '.save' },
        { label: '操作日志', value: permissionPrefix + '.operation-log.view' },
      ], tabs: [],
    })),
  }],
};

export const productPricing: FunctionModule = {
  label: '商品定价',
  value: 'supply-chain.product-pricing',
  audiences: ['supply-chain'],
  menus: [
    ...[
      ['finished-stock-pricing', '成品现货定价'],
      ['accessory-pricing', '配件定价'],
      ['slab-pricing', '大板定价'],
    ].map(([key, label]) => {
      const prefix = 'supply-chain.' + key;
      return {
        value: prefix + '.menu', label, direct: false,
        pages: [{
          label: label + '页', value: prefix,
          actions: [{ label: '操作日志', value: prefix + '.operation-log.view' }],
          tabs: [['all', '全部'], ['pending', '待定价'], ['priced', '已定价']].map(([status, tab]) => ({
            label: tab, value: prefix + '.' + status,
            actions: [
              ...(key === 'slab-pricing' ? [{ label: '批量定价', value: prefix + '.' + status + '.batch-price' }] : []),
              { label: '定价', value: prefix + '.' + status + '.price' },
            ],
          })),
        }],
      };
    }),
    ...[['store-level-coefficient', '门店级别价格系数', 'edit', '编辑'], ['guide-price-setting', '指导价设置', 'save', '保存']]
      .map(([key, label, action, button]) => {
        const prefix = 'supply-chain.product-pricing.' + key;
        return {
          label, value: prefix + '.menu', direct: false,
          pages: [{ label: label + '页', value: prefix, tabs: [], actions: [{ label: button, value: prefix + '.' + action }] }],
        };
      }),
  ],
};

export const supplyInventoryModule: FunctionModule = {
  label: '库存管理',
  value: 'supply-chain.inventory',
  audiences: ['supply-chain'],
  menus: inventoryLinks.map(({ label, permissionPrefix }) => ({
    label, value: permissionPrefix + '.menu', direct: false,
    pages: [{
      label: label + '页', value: permissionPrefix, tabs: [],
      actions: [
        { label: '详情', value: permissionPrefix + '.detail' },
        { label: '入库', value: permissionPrefix + '.inbound' },
        { label: '出库', value: permissionPrefix + '.outbound' },
        { label: '调拨', value: permissionPrefix + '.transfer' },
        { label: '盘点', value: permissionPrefix + '.count' },
        { label: '购买变更', value: permissionPrefix + '.purchase-change' },
        { label: '锁定订单', value: permissionPrefix + '.orders' },
        { label: '库存变动记录', value: permissionPrefix + '.history' },
      ],
    }],
  })),
};

const warehousePage = 'supply-chain.warehouse-management';
export const supplyWarehouseModule: FunctionModule = {
  label: '仓库管理',
  value: warehousePage,
  audiences: ['supply-chain'],
  menus: [
    {
      value: warehousePage + '.menu',
      direct: true,
      pages: [
        {
          label: '仓库管理',
          value: warehousePage,
          audiences: ['supply-chain'],
          tabs: [],
          actions: [
            { label: '新增', value: warehousePage + '.create' },
            { label: '编辑', value: warehousePage + '.edit' },
            { label: '停用/启用', value: warehousePage + '.toggle-status' },
            { label: '删除', value: warehousePage + '.delete' },
          ],
        },
      ],
    },
  ],
};
