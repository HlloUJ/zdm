# 074 供应链库存管理 · 入库弹框 11–15

[五版对比](review/index.html) · [单独打开 11](review/dialog.html#11/mixed) · [空白录入](review/index.html#11/blank) · [首次入库](review/index.html#11/first) · [新增地点](review/index.html#11/address)

沿用 [06 双栏直填](../receipt-list/review/index.html#06/mixed) 的列表结构。这一轮只比较独立弹框，01 和 06–10 保持原样。选择不同方案或场景会重新加载示例，点击「重新试用」也可以清空刚才的修改。

| 方案 | 库存和备注 | 适用场景与取舍 | 效果图 |
| --- | --- | --- | --- |
| [11 库存并列](review/index.html#11/mixed) | 一列对照库存前后，地点旁展开备注，收起后显示全文。 | 推荐。方便连续核对多个地点的数量，写备注时多点一次。 | [混合](review/11.png) · [空白](review/11-blank.png) · [展开](review/11-edit.png) |
| [12 行尾备注](review/index.html#12/mixed) | 地点下展示库存，右侧直接写备注。 | 适合经常逐处留备注，弹框较宽。 | [混合](review/12.png) · [空白](review/12-blank.png) |
| [13 随填展开](review/index.html#13/mixed) | 填数量后，行尾显示入库后数量，数量下方展开该地点的备注框。 | 适合只给部分地点补货，填写的地点多时列表会增高。 | [混合](review/13.png) · [空白](review/13-blank.png) |
| [14 备注浮层](review/index.html#14/mixed) | 库存紧邻地点名称，备注在该地点的小浮层中编辑。 | 适合优先看数量，查看备注全文需要点开。 | [混合](review/14.png) · [空白](review/14-blank.png) · [浮层](review/14-edit.png) |
| [15 分行录入](review/index.html#15/mixed) | 上排放地点、地址和库存，下排并排填两种数量和该地点备注。 | 适合逐个地点核对，滚动时仍能看到数量标签，每处多占一行。 | [混合](review/15.png) · [空白](review/15-blank.png) |

## 试用方式

- 每处独立填写已购买、未购买或两者。仅正整数计入本次入库。两栏都留空的地点不参与，即使新增了地点或填了备注也一样。
- 只有填写未购买数量的地点显示供货方。清空未购买数量会移除该地点的供货方选择，其他地点保持原值。
- 每个地点可写 200 字备注。同一地点的两种入库明细共用这一条。清空数量后，备注草稿保留到本次弹框关闭，空行不随本次入库保存。
- 各处入库后的库存为该规格在该地点的当前总库存加上两栏数量。混合示例中，中心仓 8 → 11，福建石材厂仓库 25 → 30，新增厦门周转仓 0 → 2。泉州旗舰店保持 2 张。共 3 处，已购买 7 张、未购买 3 张，总库存 35 → 45。
- 可在[首次入库](review/first-site.png)时连续[新增两处](review/first-batch.png)并一次保存，或在[新增地点](review/new-site.png)里填自定义地址。[窄屏](review/11-narrow.png)保留双栏，弹框内上下滚动。
- 保存只更改当前预览的内存示例，重新打开可核对库存。未连接真实接口。

## 预览源码

[弹框布局](ReceiptDialog.vue) · [数量与备注](draft.ts) · [样式](styles.css) · [比较页](review/index.html) · [渲染记录](review/render.json)

使用项目已有的 Vue 3、TDesign、AdminFormDialog、DecimalInput、商品与地点组件。复用原有模拟库存和新增地点表单。工作树根目录有项目依赖时，以下命令分别构建独立预览、渲染效果图并核对模拟交互。

```sh
node design-previews/supply-inventory/receipt-direct/build.mjs
node design-previews/supply-inventory/receipt-direct/render.mjs
```
