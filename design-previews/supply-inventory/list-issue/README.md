# 074 列表出库 · 库存与出库数量分区

**设计已确认，功能待实施。** 2026 年 12 月 29 日，用户确认成品现货和配件库存列表的出库设计稿。保留本版界面与模拟交互，待后续设计稿一同实施。本次未接入业务接口或真实库存。

[打开库存列表](review/index.html)　[中心仓出库](review/index.html#finished/issue)　[直接试用两地出库](review/index.html#finished/issue-mixed)　[配件出库](review/index.html#parts/issue)

本稿基于 [01 库存管理与 02 购买变更整合稿](../combined/review/index.html) 的 `6d5a9b79`。仅用于设计评审，模拟数据保存在当前页面，刷新后还原。

## 操作

- 在成品现货或配件列表中找到要出库的规格，点「入库」右侧的「出库」。没有可出库明细时入口置灰。原来的详情、入库、购买变更和明细出库仍可分别使用。
- 左侧选择存储地点，右侧上方按购买状态和供货方只读展示总库存、锁定库存、可售库存。下方单独填写出库数量和地点备注。有多个货源时，按上方库存明细的顺序分别填写「已购买出库」和「未购买出库」，供货方名称只在上方展示。
- 每条明细的可出库数等于可售库存，即总库存减去锁定库存。可售库存为零或负数时不可出库。出库数量手动填写，输入框右侧显示可出库数。点击输入框内的清空图标会清除该行数字和未结束的组字，光标保留在当前输入框。其他货源和备注不变。
- 数量留空表示不从该明细出库。输入框只接受正整数，超量时立即标红并禁用「确认出库」，超限数量不计入合计。切换地点后，原地点仍有「数量超限」提示。各地点可单独填写 200 字以内的备注，切换时保留。只填写备注会提示补填数量。
- 商品信息右侧起初显示「当前总库存」。填写数量后显示「出库前后总库存」，出库后总库存等于当前总库存减去所有地点的合计出库量。清空全部数量或有任一明细超限时恢复显示当前总库存。各地点与各输入框继续显示可出库数。
- 底部按地点和购买状态汇总。确认后整批扣减模拟库存，每条出库明细各记一次变动，同一地点共用备注。取消或点遮罩会放弃本次填写。

## 试用示例

[弧背软包餐椅](review/chair.png)当前总库存 20 把，中心仓出库 1 把时，右上角显示 20 → 19 把。地点扣减量沿用相同的入库字体，可对照[入库 +6](review/site-receipt.png)和[出库 -6](review/site-issue.png)。

[装点猫中心仓](review/index.html#finished/issue)总库存 8 张，锁定 2 张，可售 6 张。输入 `1` 后，框内显示 1，左侧显示预计扣减 `-1`，底部合计出库 1 张。连续输入 `1222`，从第二位起就会提示「超过可出库数量」，无需移出输入框。改为 6 后可确认出库。

[岩板圆餐桌](review/index.html#finished/issue-mixed)的规格库存为 35 张，其中锁定 5 张，可出库 30 张。示例已填入中心仓 2 张、福建石材厂仓库已购买 3 张和未购买 5 张，合计 10 张。点「确认出库」后，库存为 25 张，锁定 5 张，可售 20 张。进入第一行「详情」可核对库存分布、锁定订单和变动记录。从普通列表进入时数量均为空。

[列表入口](review/list.png)　[初始状态](review/empty.png)　[已购买和未购买出库](review/factory.png)　[中心仓](review/center.png)　[输入 1 时](review/first-digit.png)　[清空 11 后](review/cleared.png)　[输入 1222 时](review/limit.png)　[多地点](review/mixed.png)　[出库弹框](review/issue-dialog.png)　[超量](review/excess.png)　[配件](review/parts.png)　[窄屏](review/narrow.png)

## 复现

[入口](main.ts)复用[库存列表](../simple/StockList.vue)、[分栏入库布局](../receipt-split/split.css)和原有明细出库的数量限制。[出库弹框](IssueDialog.vue)与[模拟数据](issue.ts)仅在本设计稿启用。使用项目锁定的 Vue、TDesign、Vite 和 Playwright 依赖，在工作树根目录运行以下命令。

```sh
node design-previews/supply-inventory/simple/build.mjs --issue
node design-previews/supply-inventory/list-issue/render.mjs
```

本版以确认时的 Git 提交为准，保留本目录的展示源码、离线 HTML、效果图及渲染记录。复现时使用同一提交中的 [Vue 入口](../simple/listApp.ts)、[库存数据](../simple/listData.ts)、[商品素材](../../selection-grid/assets/)、项目公共组件和样式，以及仓库根目录的 [package-lock.json](../../../package-lock.json)。字体沿用项目设置，确认稿地点数量使用苹方，图标来自 TDesign。

[渲染脚本](render.mjs)直接打开本地 HTML，检查两类列表、跨地点和多货源、只读库存和录入区域位置、可售上限、首位数字和地点扣减、连续输入与输入法组字中的超量提示、取消与确认、订单预留、库存变动和窗口边界。浏览器与视口见[渲染记录](review/render.json)。
