import type { sheetProductDetail } from './sheet-data';

export type DetailField = { label: string; value: string | number | null };
type Product = ReturnType<typeof sheetProductDetail>;

// Illustrative category configurations for the review only. Each example points
// to a real row of the same mock pricing sheet. The detail UI only gets ordered fields.
type Example = {
  category: string;
  sku: string;
  note: string;
  labels?: Record<string, string>;
  dimensions: [string] | [string, string] | [string, string, string];
  sales: [label: string, value: DetailField['value'], key?: string][];
  basic: [string, DetailField['value']][];
};

export const categoryExamples: Example[] = [
  {
    category: '客厅家具 / 茶几', sku: '283405', note: '字段少',
    dimensions: ['dimension'],
    sales: [], basic: [],
  },
  {
    category: '餐厅家具 / 餐桌', sku: '861205', note: '常规',
    dimensions: ['feature', 'dimension'],
    sales: [['桌面高度', '750 mm'], ['边型', '小圆边']],
    basic: [['底座材质', '不锈钢'], ['台面结构', '整板'], ['安装方式', '桌面与底座分装']],
  },
  {
    category: '卫浴 / 一体盆', sku: '751081', note: '销售信息多',
    dimensions: ['feature', 'dimension', 'position'],
    labels: { feature: '盆型', dimension: '台面尺寸' },
    sales: [
      ['盆体位置', '居中', 'position'], ['盆内尺寸', '520 × 320 × 120 mm'],
      ['台面厚度', '120 mm'], ['挡水边高度', '50 mm'],
      ['龙头孔位', '单孔居中'], ['下水孔径', '45 mm'],
      ['溢水孔', '无'], ['侧边见光面', '左侧、右侧'],
    ],
    basic: [['安装方式', '靠墙悬挂']],
  },
  {
    category: '厨房家具 / 中岛台', sku: '432913', note: '基础信息多',
    dimensions: ['feature', 'dimension'],
    labels: { feature: '边角处理', dimension: '台面尺寸' },
    sales: [['完成高度', '900 mm'], ['延伸方向', '右侧']],
    basic: [
      ['石材产地', '意大利'], ['纹理方向', '顺长边'], ['拼接方式', '转角对纹'],
      ['台面结构', '整板'], ['侧板结构', '双侧落地'], ['侧板厚度', '20 mm'],
      ['背面处理', '玻纤背网'], ['加固方式', '内嵌方管'], ['防护处理', '六面防护'],
      ['台面开孔数量', 0], ['包装方式', '分件木箱'], ['安装方式', '现场拼装'],
      ['拼接说明', '台面与两侧落地板按纹路连续排版，交接处做 45° 拼角。'],
    ],
  },
  {
    category: '卫浴 / 浴室柜', sku: '580172', note: '长文本',
    dimensions: ['feature', 'dimension', 'color'],
    labels: { feature: '盆型', dimension: '柜体尺寸' },
    sales: [
      ['柜体颜色', '烟熏橡木色', 'color'], ['安装方式', '悬挂式'],
      ['盆位', '左右对称'], ['台下盆开孔尺寸', '460 × 340 mm'],
      ['龙头预留孔位', '左右各一孔'], ['抽屉布局', '双列四抽'],
      ['墙面收口及下水管避让方式', '后侧按现场墙面收口，左右两组抽屉分别预留独立下水管检修空间。'],
      ['选配件', '同色挡水条、隐藏式拉手、缓冲滑轨'],
    ],
    basic: [
      ['板材等级', '天然石材精选板'], ['柜体材质', '实木多层板'], ['门板工艺', '木皮贴面'],
      ['封边工艺', '同色封边'], ['见光侧板', '左右两侧'], ['五金品牌', null],
      ['滑轨类型', '隐藏式缓冲滑轨'], ['盆体材质', '陶瓷'], ['包装方式', '台面、柜体分箱'],
      ['石材纹理与成品色差说明', '同一台面的纹路自然延伸，转角处按相邻板面配纹。两只台下盆的开孔位置会影响成品的纹理分布。'],
      ['安装说明', '墙排管线从背部预留区穿过，柜体靠墙安装。\n台面与柜体分件包装，左右两侧按对应编号组装。'],
    ],
  },
];

const fields = (entries: Example['sales'] = []) => entries.map(([label, value, key]) => ({ key, label, value }));

export function categoryFields(product: Product, labels: Record<string, string>) {
  const example = categoryExamples.find(item => item.category === product.category);
  const sku = product.variants[0];
  const sales = [
    ...Object.entries(sku.salesAttributes).map(([key, value]) => ({ key, label: example?.labels?.[key] ?? labels[key] ?? key, value })),
    ...fields(example?.sales),
  ];
  // Keep the configured dimension order above and the remaining sales fields in their original order.
  const dimensionKeys: string[] = example?.dimensions ?? [];
  const dimensions = dimensionKeys.map(key => sales.find(field => field.key === key)).filter(field => field != null);
  return {
    dimensions: dimensions.length ? dimensions : [{ label: '', value: sku.variantLabel }],
    sales: sales.filter(field => field.key === undefined || !dimensionKeys.includes(field.key)),
    basic: [
      { label: '商品分类', value: product.category },
      { label: '供应商', value: product.supplier },
      ...product.attributes.map(({ attributeName, value }) => ({ label: attributeName, value })),
      ...fields(example?.basic),
    ],
  };
}
