# 074 调拨确认 · 调拨明细与库存变化

[打开调拨明细](review/index.html) · [直接查看库存变化](review/stock.html) · [原完整稿](../complete/review/index.html)

这是供评审的独立设计建议，使用 08-B 的录入、校验和离线模拟库存。原完整稿的预览文件保持不变。

- [调拨明细](review/details.png)按调出地点分组。每个调入地点在组内占一行，右侧显示这条路线的调拨数量。有多种购买状态时，分别列出数量和供货方。
- [库存变化](review/stock.png)按地点汇总。一处地点在本批次中无论参与多少次都只计算一次。调拨后库存等于调拨前库存加调入减调出，前后可调拨数均扣除锁定库存。表尾只汇总本批涉及的地点。
- 点击调入地点名称会切到库存变化并展开对应地点。点击库存变化里的地点可展开或收起调入来源和调出去向。[双向示例](review/both.png)中泉州旗舰店调入 1、调出 2，库存从 2 变为 1。
- 点击「取消」回到录入页，重新填写后点击「调拨」可再次核对。两个视图的「确认调拨」都对同一批模拟数据生效。不连接真实服务。

## 复现

在 074 工作区根目录执行下列命令。默认场景共 26 张，包含三处调出、四处调入、六条路线和五个不同地点。[长表](review/index.html?sample=confirm-scroll#finished/transfer-mixed)复用原有的多地点模拟数据。

```sh
node dev/task-timing.mjs measure 074 development -- node design-previews/supply-inventory/simple/build.mjs --transfer-confirm
node dev/task-timing.mjs measure 074 validation -- node design-previews/supply-inventory/transfer-confirm/render.mjs
```

[预览入口](main.ts)通过[示例数据](TransferPreview.vue)将[双视图](Review.vue)放入原确认弹框。使用项目锁定的 Playwright Chromium、中文环境、像素比 1，按 1425 × 860 截取弹框，并在 1024 × 680 核对长表。
