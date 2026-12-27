# 数量入库 · 独立弹框设计稿

[成品现货](review/index.html#finished)　[配件](review/index.html#parts)

本稿以 074 的 `49d90bd5` 为参照，单独评审入库弹框。原 01 和其他存档均保持原样。打开即显示入库弹框。取消后可选「入库示例」查看已填场景，也可从两类商品的「入库」重新填写。

## 体验路径

| 场景 | 需要核对的内容 | 效果图 |
| --- | --- | --- |
| [空白表单](review/index.html) | 购买状态和位置均需手动选择，数量按当前规格的单位填写 | [初始](review/empty.png) · [必填提示](review/required.png) |
| [装点猫仓库](review/index.html#finished/warehouse) | 选装点猫中心仓或厦门周转仓，核对地址 | [仓库](review/warehouse.png) |
| [装点猫门店](review/index.html#finished/store) | 从泉州旗舰店切换到厦门湖里店，地址跟随 | [门店](review/store.png) |
| [租户门店](review/index.html#finished/tenant) | 先选租户，再选该租户下的门店。换租户会清空原门店和地址 | [租户门店](review/tenant.png) |
| [供应商存放地](review/index.html#finished/supplier) | 装点猫已购买的餐桌可以继续放在福建石材厂仓库 | [供应商](review/supplier.png) |
| [租户其他地址](review/index.html#parts/tenant-other) | 未购买的配件可由五金厂专门预留，放在租户的临时存放点。选择「其他」填写省市区和详细地址 | [普通窗口](review/tenant-other.png) · [较矮窗口](review/manual-compact.png) |
| [供应商其他地址](review/index.html#parts/supplier-other) | 可选择已有货物存放地，也可选「其他」手填地址 | [手填地址](review/supplier-other.png) |

选择「未购买」时，沿用之前的供货方字段，仅登记已为装点猫专门预留的数量。供货方与存放位置分别选择。入库数量为正整数，右上角预览该规格总库存的变化。确认保存后更新本页示例数量和最近一次入库信息。取消保留原数量。重置体验或刷新恢复示例数据。仅使用模拟商品、机构和地址，手填位置不写入任何机构档案。

## 复现

本目录单独构建。ReceiptDialog.vue 为弹框源码，locations.ts 为位置示例，scenarios.ts 为演示初值。ReceiptReview.vue 仅用于切换商品和核对模拟结果。复用 Vue 3、TDesign、AdminFormDialog、DecimalInput、项目省市区数据、原预览的商品图片与导航模板。交互稿内嵌依赖，打开时不请求业务接口。弹框使用并排的详情选择控件。高度较小时手填地址场景将数量和备注排在同一行。

使用该任务工作树根目录和锁文件对应的依赖执行以下命令。

```sh
node design-previews/supply-inventory/receipt/build.mjs
node design-previews/supply-inventory/receipt/render.mjs
```

[渲染环境与视口](review/render.json)记录 Chromium 版本、截图尺寸与像素比。截图由专用离线预览直接生成。效果图演示连续操作，预填链接从初始数量开始。
