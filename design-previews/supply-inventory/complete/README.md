# 074 供应链库存管理完整设计稿

[打开交互设计稿](review/index.html)

只需打开一个 HTML 文件。默认显示成品现货，左侧「库存管理」可切换至配件。列表第一行的「岩板圆餐桌」包含三处库存，选择「福建石材厂仓库」可同时体验已购买和未购买两种库存。模拟操作在同一页面内联动，刷新即可还原。页面不连接业务接口。

## 查看与试用

| 页面 | 操作 | 效果图 |
| --- | --- | --- |
| [成品现货](review/index.html#finished) · [配件](review/index.html#parts) | 可以按商品或规格查询。每行依次显示「详情」「入库」「出库」「调拨」。 | [库存列表](review/list.png) |
| [库存详情](review/index.html#finished/299661244026/locations) | 查看库存分布、锁定订单、库存变动记录。可从具体地点发起入库、出库、调拨、盘点和购买变更。 | [库存分布](review/detail.png) |
| [已购买转未购买](review/index.html#finished/299661244026/change-0) · [未购买转已购买](review/index.html#finished/299661244026/change-3) | 在库存分布中选择明细，按购买状态填写供货方和数量，保存后核对两类库存。 | [购买变更](review/purchase.png) |
| [入库](review/index.html?sample=mixed#finished) | 可选择或新增存储地点，按购买状态分别填写。 | [分栏入库](review/receipt.png) |
| [出库](review/index.html#finished/issue-mixed) | 按存储地点填写可售范围内的数量，备注分别保留。 | [多地点出库](review/issue.png) |
| [调拨](review/index.html#finished/transfer-mixed) | 左侧选调出位置，中间核对库存，右侧添加调入地点和数量。每处调出位置独立保存备注，新添加的调入位置排在最上面。 | [单个调入位置](review/transfer-single.png) · [多个调入位置](review/transfer.png) |
| [调拨超限示例](review/overflow.html) | 中心仓可调拨 6 张，泉州旗舰店已填 4 张，再给厦门湖里店填 3 张。只有后填的框标红，改成 2 张即可继续。 | [累计超限](review/transfer-overflow.png) |
| [调拨确认](review/index.html?sample=confirm-origin#finished/transfer-mixed) · [长明细](review/index.html?sample=confirm-scroll#finished/transfer-mixed) | 调出地点下方显示调拨前后的可调拨数，右侧显示调入地总库存变化。组内短虚线，悬停整组浅灰。长明细上下滚动，隐藏滚动条。 | [确认调拨](review/confirm.png) · [双向调拨](review/confirm-available.png) |

## 调出位置与数量校验

[调出位置](review/transfer-origin.png)始终显示全名，悬停时不再弹出仓库地址。地址仍在中栏展示。弹框随位置名称和数量框所需宽度调整，桌面端左右各留至少 48 像素，窗口宽度不超过 991 像素时各留至少 16 像素。达到宽度上限后，长名称可换行，「数量超限」保持单行。

中栏每块库存卡始终显示「累计调拨」，按购买状态和供货方分别汇总。斜杠左侧是本次已填合计，右侧是调拨前的可售库存。还没有调入位置时从 0 开始，添加、修改或移除调入位置后实时更新。右侧输入框只填写数量。

超限时，左栏显示「数量超限」，中栏累计值变红，最后增加数量的输入框显示红色边框。框下不再显示错误文案。减少其他位置的数量不会把错误移到该位置。切换调出位置会保留已填数量和超限状态。各处小计和整批合计显示实际填写量。所有超限项修正后才能进入确认。

## 确认调拨

调出地点下的「可调拨」不含锁定库存。调拨后的数量等于调拨前可调拨数减去本批调出量，再加上本批调入量。[双向调拨示例](review/confirm-available.png)中，装点猫中心仓总库存 8 张，锁定 2 张，本批调出 6 张、调入 2 张，左侧显示「可调拨 6 → 2」，右侧调入地库存变化显示「8 → 4」。这两处和「调拨数量」列省略单位，调出小计与整批合计保留单位。

## 定稿来源

- [库存列表与详情 01](../simple/StockList.vue)和[分栏入库 16](../receipt-split/ReceiptDialog.vue)沿用原有库存稿。[购买变更 02](../purchase-change/PurchaseDialog.vue)沿用 `6d5a9b79` 的双向交互。
- [列表出库](../list-issue/IssueDialog.vue)沿用 `375e547a` 的确认稿，保留 `33bc7743` 的地点数量文案调整。
- [列表调拨 08-B](../list-transfer-multi/AllocationDialog.vue)采用 `abef80b9` 的录入弹框和[按调出地点汇总的二次确认](../list-transfer-multi/Review.vue)。
- [Vue 入口](../list-transfer-multi/main.ts)复用同一份模拟库存。[独立构建](../simple/build.mjs)锁定入库与调拨选版，历史对比稿仍可单独查看。

在任务工作区根目录生成离线文件及预览图。

```sh
node dev/task-timing.mjs measure 074 development -- node design-previews/supply-inventory/simple/build.mjs --complete
node dev/task-timing.mjs measure 074 validation -- node design-previews/supply-inventory/complete/render.mjs
```
