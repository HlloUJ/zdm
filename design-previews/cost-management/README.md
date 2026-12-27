# 077 · 采购成本价管理设计稿

[五版对照](review/compare.html)　[单文件交互预览](review/index.html)　[总览图](review/overview.png)

对照页可以按品类查看原图，点击「试填」会打开对应设计。交互预览中可用顶部的方案按钮切换布局，左侧菜单切换品类。「单独查看」打开该方案的初始画面。离线打开不需要运行后台。

## 选定版本

三类商品均采用 `ccef00ea` 中的 01 逐行明细，见下表原图。正式页面复用同一版布局，列表统一取所属商品的第一张主图。采购只更新成本，已定指导价、门店级别价格、系数和定价来源不变。实际接入见 [项目扩展](../../docs/ui/purchase-cost-extension.json) 和 [成本价管理页](../../src/pages/purchase-cost/index.vue)。

## 选版

| 方案 | 适用场景与取舍 | 成品现货 | 配件 | 大板 |
| --- | --- | --- | --- | --- |
| 01 逐行明细 | 根据编号找单条记录。规格多时重复展示商品图和名称。 | [看图](review/01-finished.png) | [看图](review/01-accessory.png) | [看图](review/01-slab.png) |
| 02 同款合并 | 推荐用于连续录入。只合并相同的商品信息，每个规格仍有独立的一行和输入框。 | [看图](review/02-finished.png) | [看图](review/02-accessory.png) | [看图](review/02-slab.png) |
| 03 规格横排 | 便于横向比较同款尺寸之间的成本。规格多时需要换行。 | [看图](review/03-finished.png) | [看图](review/03-accessory.png) | [看图](review/03-slab.png) |
| 04 双列图文 | 便于按图片同时核对两款。连续录入时视线要在两列之间移动。 | [看图](review/04-finished.png) | [看图](review/04-accessory.png) | [看图](review/04-slab.png) |
| 05 左选右填 | 适合先看大图仔细辨认款式。逐款修改需要切换所选商品。 | [看图](review/05-finished.png) | [看图](review/05-accessory.png) | [看图](review/05-slab.png) |

## 可以试填的内容

1. 在「采购管理 → 成本价管理」下选择「成品现货成本价管理」「配件成本价管理」或「大板成本价管理」。
2. 选择 02，找到米色洞石长餐桌的 1800 × 900 mm 规格。输入 2080，按回车移到下一行，也可用 Tab 切换。切换到 03 可看到刚填的金额。
3. 选择「未填写」，可继续补录，点「保存」后再移出已补齐的项。试填保存范围为当前品类的所有改动。试填后切换品类保留草稿，刷新页面恢复初始样例。清空已有金额后离开输入框会恢复原值。
4. 可按规格 ID `861206` 查成品，按 `742181` 查配件，按大板编号 `YDJ-2528-02` 查单片大板。每类 20 行，含 6 个空白金额和 1 个已填零元的示例。

## 范围与假设

成本价指装点猫向供应商采购的拿货价。采购只填写这一项金额。定价部门维护的指导价、门店级别价格等销售侧价格不在此页。保留现有独立定价页面和快捷入口。此稿没有历史采购价查询、系数或自动推算。

样例中，成品现货和配件按规格填写，大板按片填写。02 至 05 将大板按荒料编号归组展示，各片保留独立金额。分组、缺项筛选、最后修改人和时间、试填保存范围及清空处理是评审用的交互设想，不预设正式业务权限、数据规则或菜单排序。顶部方案切换条、对照页和试填链接是看稿工具。没有需要调整系统公共样式的设计差异。

本目录仅包含展示源码、示例和离线产物，复用导航外观，只有成本价菜单和演示所需控件可操作。金额、商品、编号和修改记录为样例。没有调用登录、采购或定价接口，不写入真实数据。

## 源码与复现

- [CostPage.vue](CostPage.vue) 负责页面、切换与模拟保存，[CostBoard.vue](CostBoard.vue) 负责五版布局，[CostInput.vue](CostInput.vue) 直接复用项目金额组件，[layout.css](layout.css) 负责局部排布，[sample.ts](sample.ts) 提供数据。
- 项目基线为 `103fe6b6`。依赖锁定信息见 [package-lock.json](../../package-lock.json)。本次使用 Node 24.18.0、Vue 3.5.39、TDesign Vue Next 1.20.2、Vite 8.1.2、Playwright 1.62.0。
- 使用 [管理后台列表布局](../../src/components/foundation/AdminListLayout.vue)、[公共样式](../../src/styles/index.css)、[SheetCell](../../src/pages/finished-stock/pricing/SheetCell.vue) 和 [定价表格样式](../../src/pages/finished-stock/pricing/sheet.css)。沿用项目字体、TDesign 图标和项目已有的 [商品图](../selection-grid/assets/14.jpg)、[配件图](../bundle-home/assets/accessory-catalog.jpg)、[石材图](../pricing-logs/assets/stone-atlas.png)。导航脚本和离线模板见 [build.mjs](build.mjs)。
- 原图使用 macOS 上的无头 Chromium 151.0.7922.34，中文，1560 × 960 CSS 像素，100% 缩放，DPR 1。默认展开采购菜单，全部数据，第 1 页，未搜索，未编辑。可在文件名后加 `?raw&plan=2&kind=slab` 等参数直达。另附 [预览工具条](review/chooser.png) 和 [1024 像素宽示例](review/narrow.png)。
- 各版复用相同数据，按独立入口出图。检查三类菜单、五版金额输入、键盘移动、未填写与零元、草稿、筛选、模拟保存、重新加载、全屏，以及 1560、1280、1024、900 四档宽度。对照页检查全部 15 组图和链接。

在已安装锁定依赖和配套 Chromium 的工作区根目录运行以下命令。

```sh
cd design-previews/cost-management
node build.mjs
node render.mjs
node check.mjs --inspect --match
node overview.mjs
```
