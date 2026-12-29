# 074 供应链库存管理完整设计稿

[打开出库与调拨完整设计稿](review/index.html)

从同一行选择「出库」或「调拨」。两个入口共享这一规格的模拟库存，出库会扣减库存，调拨只改变库存分布。想直接查看填好的示例，可打开同一文件中的[多地点出库](review/index.html#finished/issue-mixed)、[调拨录入](review/index.html#finished/transfer-mixed)和[调拨确认](review/index.html?sample=confirm-incoming#finished/transfer-mixed)。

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
| [调拨确认](review/index.html?sample=confirm-incoming#finished/transfer-mixed) · [进出相抵](review/index.html?sample=confirm-origin#finished/transfer-mixed) · [长明细](review/index.html?sample=confirm-scroll#finished/transfer-mixed) | 单表按调入地点汇总，直接列出各来源的调出明细。组内短虚线，悬停整组浅灰。长明细上下滚动，隐藏滚动条。 | [确认调拨](review/confirm.png) · [双向调拨](review/confirm-available.png) |

## 表单校验

入库、出库和调拨出现校验错误时，对应的「确认保存」「确认出库」或「调拨」按钮会禁用。切换地点后，未处理的错误仍会阻止整批提交。修正全部错误后按钮恢复，取消和关闭始终可用。

例如[只填入库备注](review/receipt-error.png)会立即提示补填数量。填写有效数量或清空这条备注即可解除该提示。空白表单仍可首次点击主按钮触发校验。

## 调出位置与数量校验

[调出位置详情](review/transfer-supplier-origin.png)和[确认表的调入、调出地点](review/confirm-supplier.png)中，「供应商」和「货物存放地」各自的标签在上，名称在下。[调入位置卡片](review/transfer-supplier-target.png)仍将标签和名称左右排列。各处货物存放地名称均使用黑色次级字号，完整显示。同一供应商的不同存放地独立汇总。

[调出位置](review/transfer-origin.png)始终显示全名，悬停时不再弹出仓库地址。地址仍在中栏展示。弹框随位置名称和数量框所需宽度调整，桌面端左右各留至少 48 像素，窗口宽度不超过 991 像素时各留至少 16 像素。达到宽度上限后，长名称可换行，「数量超限」保持单行。

中栏每块库存卡始终显示「累计调拨」，按购买状态和供货方分别汇总。斜杠左侧是本次已填合计，右侧是调拨前的可售库存。还没有调入位置时从 0 开始，添加、修改或移除调入位置后实时更新。右侧输入框只填写数量。

超限时，左栏显示「数量超限」，中栏累计值变红，最后增加数量的输入框显示红色边框。框下不再显示错误文案。减少其他位置的数量不会把错误移到该位置。切换调出位置会保留已填数量和超限状态。各处小计和整批合计显示实际填写量。所有超限项修正后才能进入确认。

## 确认调拨

单表按调入地点分组，依次展示调入地点、调出地点、购买状态 / 供货方、调出数量、调入地库存变化。同一调入地点的地址、调入小计和库存变化各显示一次。每个调出地点占一行，「调出数量」只计算该来源发往这里的数量。混合库存按已购买和未购买拆分，未购买的部分显示供货方。合计调拨和表内数量不带商品单位。

最右侧「调入地库存变化」内依次展示原库存、调入、调入后、调出、最终库存。调入量带正号，调出量带负号，未调出时显示 0。蓝色粗体的「调入后」等于原库存加上该地点本批从所有来源收到的总量。「最终库存」等于调入后库存减去本批调出量。

[两地互调示例](review/index.html?sample=confirm-exchange#finished/transfer-mixed)中，泉州旗舰店和装点猫中心仓各调入 1、调出 1，调入后库存分别为 3 和 9，最终库存分别为 2 和 8。[查看互调效果图](review/confirm-exchange.png)

[多地点示例](review/confirm.png)中，3 处调出、4 处调入，合计调拨 26。厦门周转仓原库存为 0，收到中心仓 3、福建石材厂仓库 7，调入后库存为 10。

可调拨数量只取调拨前的可售库存。[双向调拨示例](review/confirm-available.png)中，中心仓原有 8，调入 2 后库存为 10，再调出 6，最终库存为 4。其中锁定 2，下次可调拨 2。

## 定稿来源

- [库存列表与详情 01](../simple/StockList.vue)和[分栏入库 16](../receipt-split/ReceiptDialog.vue)沿用原有库存稿。[购买变更 02](../purchase-change/PurchaseDialog.vue)沿用 `6d5a9b79` 的双向交互。
- [列表出库](../list-issue/IssueDialog.vue)沿用 `375e547a` 的确认稿，保留 `33bc7743` 的地点数量文案调整。
- [列表调拨 08-B](../list-transfer-multi/AllocationDialog.vue)保留三栏录入和累计校验，确认时复用[按调入地点汇总的单表](../transfer-confirm/IncomingReview.vue)。
- [Vue 入口](../transfer-confirm/main.ts)复用同一份模拟库存。[独立构建](../simple/build.mjs)锁定入库与调拨选版，历史对比稿仍可单独查看。

在任务工作区根目录生成离线文件及预览图。

```sh
node dev/task-timing.mjs measure 074 development -- node design-previews/supply-inventory/simple/build.mjs --complete
node dev/task-timing.mjs measure 074 validation -- node design-previews/supply-inventory/complete/render.mjs
```
