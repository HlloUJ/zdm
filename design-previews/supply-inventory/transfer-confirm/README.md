# 074 调拨确认

## 单表 · 按调入地点汇总

[打开出库与调拨完整设计稿](../complete/review/index.html) · [单独查看确认单表](review/incoming.html) · [查看弹框效果图](review/incoming.png) · [长明细示例](review/incoming.html?sample=confirm-scroll#finished/transfer-mixed)

[单表组件](IncomingReview.vue)沿用 08-B 的模拟调拨与确认操作。同一调入地点共用一处地址、调入小计和库存变化。「调出数量」列显示各来源发往该地点的数量，混合购买状态的数量与供货方分别展示。

最右侧「调入地库存变化」内依次显示原库存、调入、调入后、调出、最终库存。蓝色粗体的「调入后」等于原库存加上本批调入量。「最终库存」等于调入后库存减去本批调出量。未调出时，「调出」显示 0。

- [两地互调示例](review/incoming.html?sample=confirm-exchange#finished/transfer-mixed)中，泉州旗舰店和装点猫中心仓各调入 1、调出 1，调入后库存分别为 3 和 9，最终库存分别为 2 和 8。
- 厦门周转仓收到中心仓 3 张、福建石材厂仓库 7 张，调入小计 +10。后者包括已购买 2 张和未购买 5 张。
- 泉州旗舰店原有 2 张，调入 1 张后有 3 张，调出 2 张后剩 1 张。中心仓原有 8 张，调入 14 张后有 22 张，调出 5 张后剩 17 张。
- 点击「取消」返回录入页，修改后再点击「调拨」可重新核对。确认只更新本页模拟数据。

单表按 1425 × 860、像素比 1 截取弹框，另以 1024 × 680 检查长表和滚动。工作区根目录下的复现命令如下。

```sh
node dev/task-timing.mjs measure 074 development -- node design-previews/supply-inventory/simple/build.mjs --transfer-incoming
node dev/task-timing.mjs measure 074 validation -- node design-previews/supply-inventory/transfer-confirm/render.mjs --incoming
```

## 历史双视图 · 调拨明细与库存变化

[打开调拨明细](review/index.html) · [直接查看库存变化](review/stock.html)

双视图保留供对照。完整设计稿采用上方按调入地点汇总的单表。

- [调拨明细](review/details.png)按调出地点分组。每个调入地点在组内占一行，右侧显示这条路线的调拨数量。有多种购买状态时，分别列出数量和供货方。
- [库存变化](review/stock.png)按地点汇总。一处地点在本批次中无论参与多少次都只计算一次。调拨后库存等于调拨前库存加调入减调出，前后可调拨数均扣除锁定库存。表尾只汇总本批涉及的地点。
- 点击调入地点名称会切到库存变化并展开对应地点。点击库存变化里的地点可展开或收起调入来源和调出去向。[双向示例](review/both.png)中泉州旗舰店调入 1、调出 2，库存从 2 变为 1。
- 点击「取消」回到录入页，重新填写后点击「调拨」可再次核对。两个视图的「确认调拨」都对同一批模拟数据生效。不连接真实服务。

### 双视图复现

在 074 工作区根目录执行下列命令。默认场景共 26 张，包含三处调出、四处调入、六条路线和五个不同地点。[长表](review/index.html?sample=confirm-scroll#finished/transfer-mixed)复用原有的多地点模拟数据。

```sh
node dev/task-timing.mjs measure 074 development -- node design-previews/supply-inventory/simple/build.mjs --transfer-confirm
node dev/task-timing.mjs measure 074 validation -- node design-previews/supply-inventory/transfer-confirm/render.mjs
```

[预览入口](main.ts)通过[示例数据](TransferPreview.vue)将[双视图](Review.vue)放入原确认弹框。使用项目锁定的 Playwright Chromium、中文环境、像素比 1，按 1425 × 860 截取弹框，并在 1024 × 680 核对长表。
