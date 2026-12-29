# 074 列表出库 · 第一版

[打开库存列表](review/index.html)　[直接试用两地出库](review/index.html#finished/issue-mixed)　[配件出库](review/index.html#parts/issue)

本稿基于 [01 库存管理与 02 购买变更整合稿](../combined/review/index.html) 的 `6d5a9b79`。仅用于设计评审，模拟数据保存在当前页面，刷新后还原。

## 操作

- 在成品现货或配件列表中找到要出库的规格，点「入库」右侧的「出库」。没有可出库明细时入口置灰。原来的详情、入库、购买变更和明细出库仍可分别使用。
- 左边选择已有存储地点，右边按购买状态与供货方分别核对总库存、锁定库存和可出库数。货源来自库存明细，地点与供货方均为只读。点击「全部」只填入本行可出库数，还可以修改。
- 数量留空表示不从该行出库。输入框只接受正整数，超过本行未锁定数量会标红并禁用确认，超限行不计入合计。各地点可单独填写 200 字以内的备注，切换时保留。只填写备注会提示补填数量。
- 底部按地点和购买状态汇总。确认后整批扣减模拟库存，每条出库明细各记一次变动，同一地点共用备注。取消或点遮罩会放弃本次填写。

## 试用示例

[岩板圆餐桌](review/index.html#finished/issue-mixed)的规格库存为 35 张，其中锁定 5 张，可出库 30 张。示例已填入中心仓 2 张、福建石材厂仓库已购买 3 张和未购买 5 张，合计 10 张。点「确认出库」后，库存为 25 张，锁定 5 张，可售 20 张。进入第一行「详情」可核对库存分布、锁定订单和变动记录。从普通列表进入时数量均为空。

[列表入口](review/list.png)　[初始状态](review/empty.png)　[多地点](review/mixed.png)　[出库弹框](review/issue-dialog.png)　[超量](review/excess.png)　[配件](review/parts.png)　[窄屏](review/narrow.png)

## 复现

[入口](main.ts)复用[库存列表](../simple/StockList.vue)、[分栏入库布局](../receipt-split/split.css)和原有明细出库的数量限制。[出库弹框](IssueDialog.vue)与[模拟数据](issue.ts)仅在本设计稿启用。使用项目锁定的 Vue、TDesign、Vite 和 Playwright 依赖，在工作树根目录运行以下命令。

```sh
node design-previews/supply-inventory/simple/build.mjs --issue
node design-previews/supply-inventory/list-issue/render.mjs
```

[渲染脚本](render.mjs)直接打开本地 HTML，检查两类列表、跨地点和多货源、数量校验、取消与确认、订单预留、库存变动和窗口边界。浏览器与视口见[渲染记录](review/render.json)。
