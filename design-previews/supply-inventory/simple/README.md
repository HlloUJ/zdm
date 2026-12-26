# 074 · 商品库存简版

[打开菜单预览](review/index.html)　[成品现货库存管理效果图](review/list-finished.png)　[配件库存管理效果图](review/list-parts.png)　[窄屏效果图](review/list-narrow.png)

「库存管理」位于「商品定价」和「仓库管理」之间。点击下方两个二级菜单，分别打开[成品现货库存管理](review/index.html#finished)和[配件库存管理](review/index.html#parts)。默认打开成品现货库存管理，支持浏览器前进和后退。

每行对应一个销售规格，展示商品信息、销售规格、总库存、锁定库存、可售库存和操作。表头和内容均左对齐，三列库存只显示常规字重的数字。只有可售库存为 0 时，数字使用 TDesign 的橙色警告色。全部锁定和实物为零都会触发，补货后有可售数量即恢复正文色。列表取消展开、分货主数量和变更货主入口。点击「详情」可直接查看当前规格的库存分布、锁定订单和库存变动记录。

商品名称下显示商品 ID，销售规格下显示规格 ID，均可单独复制。listData.ts 中每类各 12 条模拟规格，数字 ID 参照项目 CatalogId 的分类格式，不使用真实商品数据。每页默认 10 条，支持 20、50 条。复用 AdminListPage 和 TDesign 原生表格，表头随页面滚动固定在导航下方，分页紧跟本页最后一行。行操作采用默认 Space 间距，窄屏使用原生小尺寸表格。

在「商品」框输入商品名称、商品 ID 或规格 ID，点击「查询」或按回车。输入商品 ID 299661241826 可以找到两款岩板圆餐桌规格，把查询内容换成规格 ID 299661244027 可单独查看其中的 1.8 米规格。

总库存包含已锁定的货，可售库存 = 总库存 − 锁定库存。以 80 厘米的岩板餐桌底座为例，总库存 80，其中锁定 12，可售 68。预览按仓库和货主模拟锁定，未接入真实订单。入库增加总库存和可售库存，普通出库只能取用所选仓库、货主名下未锁定的数量。两项操作都保留原锁定数量。

两项菜单分别保留输入内容、已应用的条件、当前页码和每页条数。「重置」只清空当前列表的查询条件并回到第一页。入库和出库按所选规格、货主和仓库计算数量。切换菜单保留本次操作，刷新或点击列表下方「重置体验」还原两边的示例数据。其他业务菜单只用于展示。

## 库存详情方案

[五版对照与大图浏览](review/details.html)　[成品现货详情](review/index.html#finished/299661244026/1/locations)　[配件锁定订单](review/index.html#parts/299663455306/1/orders)

五版均包含五类信息。商品和库存概况常驻，另三个入口一次只展示所选明细。右上角方案下拉框只供比较，保留当前销售规格和正在查看的明细。「返回列表」或关闭侧栏后继续原列表的查询和分页。

| 方案 | 使用方式 | 库存分布 | 锁定订单 | 库存变动记录 |
| --- | --- | --- | --- | --- |
| 01 顶部导航 | 横向导航，表格可用宽度最大，适合跨仓对照。 | [体验](review/index.html#finished/299661244026/1/locations) | [体验](review/index.html#finished/299661244026/1/orders) | [体验](review/index.html#finished/299661244026/1/history) |
| 02 左侧摘要 | 推荐。左侧一直显示商品、数量和导航，右侧首屏能放下更多记录。窄屏时摘要移到顶部。 | [体验](review/index.html#finished/299661244026/2/locations) | [体验](review/index.html#finished/299661244026/2/orders) | [体验](review/index.html#finished/299661244026/2/history) |
| 03 按仓联查 | 选仓后，三个明细沿用同一仓库，切换仓库时重回第一页。上方保留全部仓库合计。 | [体验](review/index.html#finished/299661244026/3/locations) | [体验](review/index.html#finished/299661244026/3/orders) | [体验](review/index.html#finished/299661244026/3/history) |
| 04 按负责人联系 | 右侧按负责人汇总当前规格的锁定，点击姓名查订单，支持复制该负责人名下的核对信息。 | [体验](review/index.html#finished/299661244026/4/locations) | [体验](review/index.html#finished/299661244026/4/orders) | [体验](review/index.html#finished/299661244026/4/history) |
| 05 侧栏速查 | 列表保留在侧栏后，按 Esc 或关闭侧栏即可查看其他规格。可用宽度较小。 | [体验](review/index.html#finished/299661244026/5/locations) | [体验](review/index.html#finished/299661244026/5/orders) | [体验](review/index.html#finished/299661244026/5/history) |

### 五类信息与体验路径

1. 商品信息。缩略图、名称、销售规格和两个可复制的 ID，用于核对当前规格。
2. 库存概况。常驻数字为全部仓库合计，分别显示总库存、锁定库存和可售库存。可售为零时使用警告色。
3. 库存分布。仓库下按货主分行，点「地址」[查看并复制地址](review/detail-address.png)。选择某一行的「查看订单」或「变动记录」，自动按该仓库和货主筛选目标明细。[按仓联查示例](review/detail-warehouse.png)
4. 锁定订单。按订单号或负责人查找，查看锁定数量、仓库、货主、订单负责人和电话。手机号和订单号均可复制。负责人电话未登记时显示「暂未登记」。[窄屏示例](review/detail-narrow.png)
5. 库存变动记录。按变动时间从新到旧展示入库、出库和货主变更，可按日期、类型、仓库、货主查询。每笔列出数量、货主库存前后值、本仓合计、操作人和备注。筛选任一方都能找到货主变更记录。第一款餐桌示例中，福建石材厂从 22 变为 20，装点猫从 3 变为 5，整仓仍为 25。

三个明细各自保留查询条件、页码和每页条数，默认每页 5 条，支持 10 条或 20 条。打开[配件订单](review/index.html#parts/299663455306/1/orders)，共 12 笔，中心仓锁定 4，泉州五金厂仓库锁定 8。翻到第 2 页，切到「库存变动记录」选择「近7天」后查询，再回来可继续看第 2 页。

从列表为同一规格模拟入库或出库后，新记录会出现在变动记录顶部。货主变更仅演示历史记录。该版保持已定列表和操作入口不变。[全部锁定](review/index.html#finished/299655204765/1/orders)、[有货但无锁定](review/index.html#parts/299657865353/1/orders)、[没有库存](review/index.html#parts/299660235178/1/locations)和[未登记电话](review/index.html#parts/299660235181/1/orders)可分别体验。

所有商品、库存、仓库地址、订单、联系人和电话均为本地示例。复制只把所选内容写到剪贴板，不拨号或发送消息。预览没有接入真实服务。变动数据保存在当前页面，刷新或重置体验会恢复示例数据。

## 预览源码与复现

详情由 StockDetail.vue 和 DetailBody.vue 组合布局，detailState.ts 管理各明细条件，DistributionTable.vue、HeldOrders.vue、MovementTable.vue 复用 DetailList.vue。detail.ts 提供锁定订单和负责人，ledger.ts 从零按顺序回放变动并校验各仓各货主的期末数量。当前列表使用 StockList.vue。InventorySide.ts 将 inventoryPages.ts 中的两个本地预览入口接入侧栏模板，复用前版的商品、出入库表单和示例数据。使用项目锁定的依赖在任务工作树根目录运行以下命令。核对结果见 [list-render.json](review/list-render.json)。

```sh
node design-previews/supply-inventory/simple/build.mjs
node design-previews/supply-inventory/simple/render-list.mjs
```

## 上一版完整流程存档

[打开旧版交互原型](review/flows.html)　[查看旧版 10 张操作效果图](review/gallery.html)

以下为 9e760134 的旧版说明。

这是供应链端的独立离线设计预览。单独打开 flows.html 即可操作，图集与 PNG 请放在同一目录。页面使用模拟数据，刷新或点击「重置体验」会还原库存和记录。顶栏、侧栏沿用后台导航外观，仅供展示。

## 用一张餐桌试完三个操作

打开后首行已展开。直径 1.5 米的岩板圆餐桌有 35 张，中心仓有 10 张。福建石材厂仓库有 25 张，其中装点猫有 5 张，福建石材厂有 20 张。

1. 点击该行「入库」。货主选装点猫，仓库选福建石材厂仓库，填 5，确认保存。装点猫在工厂仓的库存从 5 张变为 10 张。
2. 点击「出库」。选择福建石材厂仓库中属于装点猫的那 10 张。尝试填 11 会出现库存不足提示，改填 5 并确认保存。
3. 点击「变更货主」。选福建石材厂的 20 张，填 5。核对装点猫增加 5 张、工厂减少 5 张并保存。工厂仓仍有 25 张。
4. 展开本行，点「变动记录」查看本次操作。搜索「梯形钢制桌腿」可试配件首次入库。

| 状态 | 装点猫自有 | 供应商库存 | 全仓合计 |
| --- | ---: | ---: | ---: |
| 初始 | 15 | 20 | 35 |
| 入库后 | 20 | 20 | 40 |
| 出库后 | 15 | 20 | 35 |
| 变更货主后 | 20 | 15 | 35 |

## 上一版设计取舍

- 按规格列出成品现货和配件，包括零库存规格。展开后按仓库查看每位货主的实物数量。每次操作都在一张表单内预览和保存，变动记录放在对应规格下。
- 为减少选择，示例为每个规格关联一家供应商。货主和存放仓库独立选择。变更货主时自动带出另一方，保留原仓库。示例数量按整件计，出库和变更均受所选货主在该仓的实物数量限制。
- 这版只演示实物库存。门店、采购、调拨、盘点、订单锁定、配货和单据管理均未纳入。商品资料、上架规则、正式仓库、权限和真实数据均未改动。旧稿在上级目录和 integrated 目录中保留。

## 复现上一版流程

在管理后台任务工作树根目录使用项目锁文件对应的依赖以及 Playwright Chromium。

```sh
node design-previews/supply-inventory/simple/build.mjs --flows
node design-previews/supply-inventory/simple/render.mjs
```

Inventory.vue 和 Breakdown.vue 提供总表及仓库明细。ActionForm.vue 使用公共 AdminFormDialog。Effect.vue 为表单和 History.vue 共用的数量变化视图。model.ts 只在当前页面内管理示例数据。图片来自同项目 selection-grid/assets，导航复用上级目录中的展示数据。截图由预览直接生成，渲染信息见 [render.json](review/render.json)。
