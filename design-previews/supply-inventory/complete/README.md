# 074 供应链库存管理完整设计稿

[打开完整库存设计稿](review/index.html)

从同一行选择「入库」「出库」或「调拨」。三个入口共享这一规格的模拟库存，入库增加库存，出库扣减库存，调拨只改变库存分布。想直接试用各个步骤，可打开同一文件中的[选择存储地点](review/receipt-picker.html)、[多地点出库](review/index.html#finished/issue-mixed)、[调拨录入](review/index.html#finished/transfer-mixed)、[选择调入地点 05](review/picker-05.html)和[确认调拨 01 · 分配清单](review/confirm-01.html)。

只需打开一个 HTML 文件。默认显示成品现货，左侧「库存管理」可切换至配件。列表第一行的「岩板圆餐桌」包含三处库存，选择「福建石材厂仓库」可同时体验已购买和未购买两种库存。模拟操作在同一页面内联动，刷新即可还原。页面不连接业务接口。

## 查看与试用

| 页面 | 操作 | 效果图 |
| --- | --- | --- |
| [成品现货](review/index.html#finished) · [配件](review/index.html#parts) | 可以按商品或规格查询。每行依次显示「详情」「入库」「出库」「调拨」。 | [库存列表](review/list.png) |
| [库存详情](review/index.html#finished/299661244026/locations) | 查看库存分布、锁定订单、库存变动记录。可从具体地点发起入库、出库、调拨、盘点和购买变更。 | [库存分布](review/detail.png) |
| [已购买转未购买](review/index.html#finished/299661244026/change-0) · [未购买转已购买](review/index.html#finished/299661244026/change-3) | 在库存分布中选择明细，按购买状态填写供货方和数量，保存后核对两类库存。 | [购买变更](review/purchase.png) |
| [入库](review/index.html?sample=mixed#finished) | 点击「添加存储地点」可跨分类多选，按购买状态分别填写数量。 | [分栏入库](review/receipt.png) |
| [选择存储地点](review/receipt-picker.html) | 成品和配件都可跨分类多选存储地点，确认后返回入库单。 | [跨分类选择四处地点](review/receipt-picker.png) |
| [出库](review/index.html#finished/issue-mixed) | 按存储地点填写可售范围内的数量，备注分别保留。 | [多地点出库](review/issue.png) |
| [调拨](review/index.html#finished/transfer-mixed) | 左侧选调出地点，中间核对库存，右侧添加调入地点和数量。每处调出地点独立保存备注，新添加的调入地点排在最上面。 | [单个调入地点](review/transfer-single.png) · [多个调入地点](review/transfer.png) |
| [选择调入地点 05](review/picker-05.html) | 可跨分类搜索、多选，右侧按添加时间倒序显示。确认后一次带回当前调出地点。 | [跨分类选择三处地点](review/picker-05.png) |
| [调拨超限示例](review/overflow.html) | 中心仓可调拨 6 张，泉州旗舰店已填 4 张，再给厦门湖里店填 3 张。只有后填的框标红，改成 2 张即可继续。 | [累计超限](review/transfer-overflow.png) |
| [确认调拨 01](review/confirm-01.html) · [多地点调拨](review/index.html?sample=confirm-incoming#finished/transfer-mixed) · [进出相抵](review/index.html?sample=confirm-origin#finished/transfer-mixed) · [长明细](review/index.html?sample=confirm-scroll#finished/transfer-mixed) | 按调出地点分组，左侧显示调出总数，右侧分两列展示调入地点和数量。组内使用短虚线，悬停整组浅灰。长明细上下滚动，隐藏滚动条。 | [分配清单](review/confirm-01.png) · [多地点调拨](review/confirm.png) · [双向调拨](review/confirm-available.png) |

## 表单校验

入库、出库和调拨出现校验错误时，对应的「确认保存」「确认出库」或「调拨」按钮会禁用。切换地点后，未处理的错误仍会阻止整批提交。修正全部错误后按钮恢复，取消和关闭始终可用。

例如[只填入库备注](review/receipt-error.png)会立即提示补填数量。填写有效数量或清空这条备注即可解除该提示。空白表单仍可首次点击主按钮触发校验。

调拨合计只统计已填数量，校验会检查所有调出地点。点击「调拨」后，如果还有空白的调入地点，左栏会在对应调出地点标出[待填数量](review/transfer-pending.png)。点击标记所在的调出地点，自动滚动到漏填项并聚焦输入框。补齐或移除所有空白项且数量未超限后，[调拨按钮恢复可用](review/transfer-ready.png)。两个示例的合计都是 11 张。

## 调出地点与数量校验

[调出地点详情](review/transfer-supplier-origin.png)、[调入地点卡片](review/transfer-partners.png)和[调拨确认清单](review/confirm-supplier.png)使用相同的上下排版。第一行用较大字号显示货物存放地全名，第二行用次级字体显示供应商或租户全名，省去字段标题。自有仓库和门店只显示地点名。录入时保留详细地址，同一供应商的不同存放地独立汇总。

[调出地点](review/transfer-origin.png)始终显示全名，悬停时不再弹出仓库地址。地址仍在中栏展示。弹框随位置名称和数量框所需宽度调整，桌面端左右各留至少 48 像素，窗口宽度不超过 991 像素时各留至少 16 像素。达到宽度上限后，长名称可换行，「数量超限」保持单行。

中栏每块库存卡始终显示「累计调拨」，按购买状态和供货方分别汇总。斜杠左侧是本次已填合计，右侧是调拨前的可售库存。还没有调入地点时从 0 开始，添加、修改或移除调入地点后实时更新。右侧输入框只填写数量。

超限时，左栏显示「数量超限」，中栏累计值变红，最后增加数量的输入框显示红色边框。框下不再显示错误文案。减少其他位置的数量不会把错误移到该位置。切换调出地点会保留已填数量和超限状态。各处小计和整批合计显示实际填写量。所有超限项修正后才能进入确认。

## 地点分类与查询

[入库的「添加存储地点」](review/receipt-picker.html)和[调拨的「添加调入地点」](review/picker-05.html)共用 05 版已选清单。可按地点名称、所属单位或详细地址搜索。切换分类和搜索时保留勾选结果，右侧按添加时间倒序排列，可逐项移除或清空。

| 分类 | 可选范围 | 岩板圆餐桌入库 | 首次入库 | 中心仓调出 |
| --- | --- | --- | --- | --- |
| 全部 | 汇总以下四类的可选地点 | 14 处 | 17 处 | 16 处 |
| 平台仓库 | 供应链端维护且生效的仓库 | 2 处 | 3 处 | 2 处 |
| 合伙人门店 | 生效的城市合伙人名下，门店类型为城市合伙人且生效的门店 | 5 处 | 6 处 | 6 处 |
| 内部供应商 | 门店类型为成品供应商且生效的门店 | 2 处 | 2 处 | 2 处 |
| 外部供应商 | 供应链端维护且生效的供应商，按货物存放地列出 | 5 处 | 6 处 | 6 处 |

表中数量来自[离线名录](../transfer-options/picker/catalog.ts)，随搜索和已添加地点变化。同一供应商的多个存放地可分别选择。大板供应商的地点不在这四类中。

- 入库时点击「添加存储地点」打开「选择存储地点」弹框。清单排除入库单上已有的地点。岩板圆餐桌示例已列出装点猫中心仓、泉州旗舰店和福建石材厂仓库。[首次入库](review/index.html?sample=first#finished)直接打开地点选择弹框。点击「确认选择」后，最近添加的地点排在首行并自动选中。原来的数量、供货方和备注保留，只有填了数量的地点计入合计。
- 调拨时点击「添加调入地点」打开「选择调入地点」弹框。清单排除当前调出地点和已从该处添加的地点。点击「确认选择」将选中地点和地址带回当前调出地点，已有数量和备注保留。

两个入口都只读地点资料。平台仓库地址由供应链仓库资料提供，合伙人门店和内部供应商地址取自对应门店，外部供应商地址取自供应商的货物存放地。地址由各来源模块维护。设计稿从[离线示例名录](../receipt/locations.ts)读取数据，未连接真实接口。

「泉州备货仓」是[尚未登记地址的示例](../transfer-options/review/picker-05-source.png)。选择区和已选清单用次级文字显示「暂未登记地址」，点击即可选中，入库和调拨都能继续。该提示仅用于展示，不参与搜索或写入库存记录。

## 确认调拨

完整稿采用 [01 分配清单](review/confirm-01.html)。每组左侧列出调出地点和调出总数，右侧列出各调入地点与收到的数量。窄屏下调入地点排成一列。相同调出地发往同一地点的已购买和未购买数量合并显示。商品旁的调出和调入地点分别去重，合计调拨为所有组的调出数量之和。合计和明细数量均省略商品单位。

- [选定稿示例](review/confirm-01.png)中，装点猫中心仓、泉州旗舰店、福建石材厂仓库分别调出 4、2、4，共 8 条路线，调入 5 处，合计 10。示例按已购买库存预填。点「取消」可回到同一份录入内容，改量后点「调拨」重新核对。
- [单个调入地点](review/confirm-single.png)中，福建石材厂仓库调出已购买 1、未购买 1。清单合并为一笔，调出 2，泉州旗舰店调入 2。
- [分配示例](review/confirm-allocation.png)中，装点猫中心仓调出 2，厦门周转仓、泉州旗舰店各收到 1。泉州旗舰店另调出 1 到水头成品库。福建石材厂仓库调出 4，厦门周转仓、装点猫中心仓各收到 2。
- [多地点示例](review/confirm.png)中，3 处调出、4 处调入，合计调拨 26。福建石材厂仓库调出 19，其中厦门周转仓收到 7，装点猫中心仓收到 12。
- [两地互调示例](review/index.html?sample=confirm-exchange#finished/transfer-mixed)中，泉州旗舰店和装点猫中心仓各调出 1 给对方，分两组展示，合计调拨 2。[查看互调效果图](review/confirm-exchange.png)

## 定稿来源

- [库存列表与详情 01](../simple/StockList.vue)和[分栏入库 16](../receipt-split/ReceiptDialog.vue)沿用原有库存稿。[购买变更 02](../purchase-change/PurchaseDialog.vue)沿用 `6d5a9b79` 的双向交互。
- [列表出库](../list-issue/IssueDialog.vue)沿用 `375e547a` 的确认稿，保留 `33bc7743` 的地点数量文案调整。
- [列表调拨 08-B](../list-transfer-multi/AllocationDialog.vue)保留三栏录入和累计校验，由[调拨确认](../transfer-confirm/IncomingReview.vue)按当前录入数量生成分组，复用选定的 [01 分配清单](../transfer-options/confirm/ShipmentList.vue)。
- [分栏入库](../receipt-split/ReceiptDialog.vue)与[调拨录入](../transfer-confirm/TransferPreview.vue)共用 [05 弹框](../transfer-options/picker/Picker.vue)、[已选清单](../transfer-options/picker/SiteChecklist.vue)和[地点分类与查询规则](../transfer-options/picker/catalog.ts)。
- [Vue 入口](../transfer-confirm/main.ts)复用同一份模拟库存。[独立构建](../simple/build.mjs)锁定入库与调拨选版，历史对比稿仍可单独查看。

在任务工作区根目录生成离线文件及预览图。

```sh
node dev/task-timing.mjs measure 074 development -- node design-previews/supply-inventory/simple/build.mjs --complete
node dev/task-timing.mjs measure 074 validation -- node design-previews/supply-inventory/complete/render.mjs
```
