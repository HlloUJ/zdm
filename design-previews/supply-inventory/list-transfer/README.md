# 074 商品库存列表调拨 · 五版交互稿

[打开五版对比](review/compare.html)　[从成品现货列表开始](review/index.html#finished)　[从配件列表开始](review/index.html#parts)　[查看二次确认](review/review.png)

本轮供设计选型。沿用 074 的[库存整合稿](../combined/review/index.html)、[已确认的列表出库稿](../list-issue/review/index.html)（`375e547a`）与详情单地点调拨。所有操作仅使用当前预览中的模拟库存，刷新或切换方案即可还原。未接入业务服务。

## 怎么看

顶部可切换方案，右侧可切换「多地点示例」「空白调拨」「从列表进入」「配件调拨」。点圆形箭头重置当前场景，点「独立打开」可在没有对比栏的窗口中从该场景开始。通过[列表操作区](review/list.png)的「出库」右侧「调拨」进入时，默认没有预填数量或调入地点。

| 方案 | 调出地点与数量的操作 | 适用情形 | 效果图 |
| --- | --- | --- | --- |
| [01 分栏切换](review/compare.html#01) | 左侧逐处切换，右侧先看库存明细，再填写数量。已填地点保留调出小计。 | 延续列表出库的使用习惯，适合逐处核查。 | [初始](review/blank.png) · [多地点](review/01.png) |
| [02 整表录入](review/compare.html#02) | 按地点和购买状态列出全部明细，填有数量的行才参与调拨。 | 需要跨地点比较可售库存、连续录入多行。 | [整表](review/02.png) |
| [03 勾选地点](review/compare.html#03) | 勾选一处或多处，下方集中录入所选明细。取消勾选不计入合计，重新勾选可恢复。 | 已确定参与地点，需要同时核对各处数量。 | [成品现货](review/03.png) · [配件](review/parts.png) |
| [04 逐处添加](review/compare.html#04) | 搜索并依次添加调出地点，右侧显示调入前后库存。移除地点即清空该处数量。 | 地点较多，但一批只涉及少数地点。 | [添加地点](review/04.png) |
| [05 分步调拨](review/compare.html#05) | 先按购买状态录入，再核对已填地点、选择去向。可返回上一步修改。 | 先凑齐调出数量，再安排调入地点。 | [填写数量](review/05.png) · [选择去向](review/05-target.png) |

## 本轮采用的设计假设

- 一次从一个规格的一处或多处调出，统一调入一处，整批共用一条可选备注，最多 200 字。支持装点猫仓库、门店和供应商存放点，沿用详情调拨的供应商或租户选择与「其他」地址。调出和调入地点不能相同。
- 各条明细的可调拨数取可售库存，锁定库存保留。可调拨数为零时禁用，输入正整数。超量时在当前字段提示并禁止继续，超出上限的明细不参与合计。已购买、未购买和不同供货方分别核算，调拨后保留原购买状态与供货方。
- [二次确认](review/review.png)展示调入地点、调入前后库存、各处明细及合计。取消可返回原表继续修改。确认后可进入预览详情核对库存分布与变动记录。
- 成品示例从装点猫中心仓调出已购买 2 张，从福建石材厂仓库调出已购买 3 张和未购买 5 张，一共调入厦门周转仓 10 张。该规格总库存 35 张、锁定 5 张、可售 30 张均保持不变。

## 展示源码和复现

[独立入口](main.ts)只为本稿启用列表调拨。展示组件包括[调拨与确认弹框](TransferDialog.vue)、[调出地点](Sources.vue)、[调入地点](Destination.vue)、[数量输入](Quantity.vue)、[模拟数据与校验](draft.ts)和[样式](transfer.css)。复用[列表](../simple/StockList.vue)、[明细调拨](../simple/transfer.ts)、[调入地点选择](../simple/transferLocation.ts)及项目 Vue 3、TDesign、商品图片和字体设置。

使用本版本工作树及[锁定依赖](../../../package-lock.json)，在项目根目录运行以下命令。构建产物为独立的 `review/index.html`，对比页与它放在同一目录。

```sh
node design-previews/supply-inventory/simple/build.mjs --transfer
node design-previews/supply-inventory/list-transfer/render.mjs
```

[预览检查脚本](render.mjs)验证五版对比切换、两类列表、单处与多处调拨、输入法组字和清空、超量、同址限制、取消返回、确认后库存分布、锁定订单和变动记录。效果图来自同一离线页面，见[渲染记录](review/render.json)及[对比页效果](review/compare.png)。
