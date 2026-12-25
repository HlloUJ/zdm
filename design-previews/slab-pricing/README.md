# 071 大板定价与商品详情设计

[打开离线交互预览](review/index.html) · [定价表](review/pricing.png) · [商品详情](review/detail.png) · [部分填写](review/partial.png) · [全屏](review/fullscreen.png)

本稿只做管理后台「商品定价 → 大板定价」的交互预览。导航和账号是静态展示。直接打开本地 HTML 即可试填，页面禁止发起网络连接，保存只更新当前页面内存，刷新恢复样例。

## 对照依据

沿用「070 优化定价页面信息布局」定稿的 07 版和自适应详情，来源为同仓库 `ca427674a378b82ce420695a3fe855383ad8dd39` 的 `design-previews/finished-pricing/`。从该版本取定价表、编辑单元格、价格联动、样式和详情分区，去掉未选用的方案和分类切换。保留 Vue 3、TDesign、项目导航模板、工具栏、分页、价格来源确认、商品 ID 复制和媒体预览弹窗。大板字段参照 `src/pages/slab/management/index.vue` 及 `src/services/slabs.ts`。所有展示源文件均在本目录内，构建不依赖 070 的工作区。

- 每条大板记录显示一行，按创建时间倒序。固定列为缩略图、大板名称与商品 ID、大板编号与尺寸。编号下面依次显示长、宽、高和面积。面积沿用长乘宽换算平方米的展示方式，不参与定价。没有规格、规格 ID 或选择规格的步骤。
- 搜索沿用一个输入框，合并演示大板名称、ID、大板编号和荒料编号查询。列表有「全部大板」和「缺价大板」，按保存后的门店拿货价判断缺价。只缺指导价的样例可搜索商品 ID `106209`。
- 成本价只读。指导价和每个门店级别独立。填写系数或拿货价会更新另一项并转为手工，点「手」或「跟」需确认后切换。可用方向键、Tab、Enter 和 Shift 反向移动，支持跨页。普通、页内全屏均保留行列高亮。按 Esc 逐层退出查看状态。
- 选择「缺价大板」，为罗马洞石 `LM-278-18` 填写 A 级拿货价 2730，C 级留空，点击保存。A 级系数为 1.40，B 级维持 2925，C 级仍待填。该行保留。另一片 `YDJ-281-18` 补齐 B 级后在保存时移出缺价范围。切换筛选或打开详情均不丢失草稿。
- 右侧「商品详情」使用 070 的 872px 自适应抽屉。顶部展示主图、名称、商品 ID、大板编号和尺寸。基础信息显示品种、产地、纹理、色系、等级、误差和已填扣角，按长 × 宽合并同一处扣角。销售信息沿用大板的供应商和荒料编号。图文描述展示可放大的扫描图和设计图。无主图时示例使用扫描图，正文不再重复。未模拟商品视频。
- 定价区以 070 选定的键盘录入与部分保存为演示范围。未接入业务 API、账号权限、批量定价、正式校验、库存或真实数据，不改变现有入口与业务规则。

## 素材和复现

提供 200 条模拟记录，其中 24 条缺少门店拿货价。示例系数、A 至 J 十档门店及指导价配置只供预览。品种、编号、供应商、价格、尺寸及图片关联均为示例。设计图复用项目 `../selection-grid/assets/` 的 13、14、15、16、18 号场景。石材主图与扫描图取自本次内置 ImageGen 生成的[石材纹理图集](assets/stone-atlas.png)，由 `slabs.ts` 按单元取样。

从任务工作区根目录使用本版本的 `package-lock.json`，准备依赖后运行预览专用命令。

```sh
node design-previews/slab-pricing/build.mjs
node design-previews/slab-pricing/render.mjs
```

`review/index.html` 是本地生成的单文件入口。渲染脚本使用离线 Chromium 151.0.7922.34、简体中文、100% 缩放、DPR 1，基准视口 1745 × 860。另核对 1440、1280、1120 宽的桌面布局。截图分别为第一页初态、第一行商品详情、缺价筛选下两条未保存记录、全屏第四行 C 级高亮。复制操作使用隔离的模拟剪贴板。

<details>
<summary>石材图库生成提示词</summary>

Generate one square texture atlas for a natural architectural stone catalogue. A strict 2 column by 4 row grid of EIGHT distinct stone surfaces, eight equal horizontal rectangles, each exactly 2:1 wide. A single edge-to-edge contact print with absolutely zero borders, zero gaps, zero dividers, no frame: the boundaries are simply a precise abrupt switch of material at 50% of width, and at 25%, 50% and 75% of height. Top down, flat even light, authentic photorealistic high resolution scans of whole polished stone slabs, extremely fine mineral detail, crisp. No reflections or glare. No room, props, shadows, text, branding or numbers. Each surface fills its entire cell.
Top left: luminous warm ivory Calacatta marble, graceful branching diagonal cloudy grey veins with fine honey gold strands. Top right: deep forest emerald Verde Alpi marble full of contrasting thin white veins. Second row left: warm grey Italian grey marble, subtle layers and fine white hairlines. Second row right: creamy sand beige vein cut Roman travertine, horizontal linear bands and delicate brown pores. Third row left: black Nero Marquina with sparse decisive long lightning-like white veins. Third row right: pale icy jade blue white translucent onyx with waves. Bottom left: dark chocolate Emperador marble with a network of caramel veins. Bottom right: cool white Carrara marble with fine misty gray feathers. Exactly two across and four down, perfectly square total image.

</details>
