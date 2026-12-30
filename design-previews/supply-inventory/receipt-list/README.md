# 074 供应链库存管理 · 入库弹框 06–10

[切换五版](review/index.html)　[单独试用 06](review/dialog.html#06/mixed)　[从空白开始](review/index.html#06/blank)　[首次入库](review/index.html#06/first)　[新增地点](review/index.html#06/address)

这里只展示入库弹框。方案切换和场景选项放在弹框之外，切换时会重新载入模拟数据。独立入口没有管理后台外壳，原有 01 方案和前一轮预览保持原样。

| 方案 | 适用场景和取舍 | 效果图 |
| --- | --- | --- |
| [06 双栏直填](review/index.html#06/mixed) | 适合连续录入。数量分为已购买和未购买两列，直接填数就能选中地点。只用一种状态时会有一列留空。 | [查看](review/06.png) |
| [07 同址加行](review/index.html#07/mixed) | 大部分地点只用一种状态时，选一次状态，填一个数量。点加号增加另一种状态，混合入库多一步。 | [查看](review/07.png) |
| [08 状态切换](review/index.html#08/mixed) | 适合先确认购买状态。选择「两种都有」再填写两项数量。每行都要选一次，横向占用更多空间。 | [查看](review/08.png) |
| [09 先勾地点](review/index.html#09/mixed) | 适合地点多、只给少数地点入库的情况。上方勾选目标，下方只列选中的地点，取消勾选会清空该地点的输入。 | [查看](review/09.png) |
| [10 行内浮层](review/index.html#10/mixed) | 适合先浏览地点和现存量，再逐处填写。主表保留入库明细摘要，点击「填写」或「修改」进入浮层。 | [列表](review/10.png) · [浮层](review/10-edit.png) |

建议先试 06。原有地点、当前库存和入库后库存都能直接对照，两种状态填在同一行。未购买部分按地点选供货方，供货方与存放单位可不同。新增地点使用独立表单，地址选择和手填字段都不占数量行。

## 核对示例

- 五版默认均为岩板圆餐桌 1.5 米款。中心仓入库已购买 3 张，福建石材厂仓库入库已购买 2 张、未购买 3 张，新增厦门周转仓入库已购买 2 张。泉州旗舰店未参与。3 处共入库 10 张，规格总库存从 35 变为 45。
- [首次入库](review/first-site.png)可以连续新增两个地点，再[一次保存](review/first-batch.png)。[手填地址](review/new-site.png)使用「供应商」下的「其他」。同一批共用备注，各地点各自填写数量和供货方。
- [窄屏示例](review/06-narrow.png)将库存前后和供货方移至地点下，数量仍可直接填写。可在弹框内上下滚动。
- 所有数据只存放在当前预览的内存中。保存后可重新打开查看库存。切换设计或场景、点击「重新试用」或刷新页面都可恢复示例。

## 复现

[弹框源码](ReceiptDialog.vue)和[数量控件](Quantity.vue)由 Vue 3、TDesign 及 AdminFormDialog 组成。复用相邻预览已有的商品、地点、正整数输入、购买状态、供货方选择及模拟入库数据。只向本目录的 review 写出预览和原始截图。未连接接口，未将候选稿接入 01。

在工作树根目录使用项目已有依赖运行以下命令。截图按实际弹框范围留边，记录见[渲染清单](review/render.json)。

```sh
node design-previews/supply-inventory/receipt-list/build.mjs
node design-previews/supply-inventory/receipt-list/render.mjs
```
