# 数量入库 · 独立弹框设计稿

[成品现货](review/index.html#finished)　[配件](review/index.html#parts)

本稿沿用 074 的独立预览 `21715c62`，单独评审入库弹框。原 01 和其他存档均保持原样。打开即显示入库弹框。取消后可选「入库示例」查看已填场景，也可从两类商品的「入库」重新填写。

## 未购买时如何选择供货方

「装点猫购买」选「未购买」后增加一行供货方。打开[供货方下拉框](review/provider-options.png)，可在同一个输入框中按名称搜索供应商和租户。选中后，名称后标明其所属类别。

工作人员仍需按实际情况选择四类存放位置之一。所选类型与供货方一致时，「详细位置」左侧默认显示「同供货方」，右侧直接选择门店或货物存放地。货物交给同类的另一家单位存放时，点开「同供货方」即可[另选存放单位](review/different-provider.png)。位置属于装点猫时，只选具体仓库或门店。

变更供货方时，跟随供货方的旧地点和地址会清空，需要重新选择。另行选定的存放单位和地址会保留。保存时记录实际单位名称。规格和规格 ID 使用项目次级字体，仍可复制规格 ID。

## 体验路径

| 场景 | 需要核对的内容 | 效果图 |
| --- | --- | --- |
| [空白表单](review/index.html) | 购买状态和位置均需手动选择，数量按当前规格的单位填写 | [初始](review/empty.png) · [必填提示](review/required.png) |
| [供应商供货并存放](review/index.html#finished/supplier-here) | 福建石材厂单独预留的餐桌放在该厂仓库 | [同供货方](review/supplier-here.png) |
| [租户供货并存放](review/index.html#parts/tenant-here) | 悦居家居单独预留的配件放在其泉州东海店 | [同供货方](review/tenant-here.png) |
| [装点猫仓库](review/index.html#finished/warehouse) | 选装点猫中心仓或厦门周转仓，核对地址 | [仓库](review/warehouse.png) |
| [装点猫门店](review/index.html#finished/store) | 从泉州旗舰店切换到厦门湖里店，地址跟随 | [门店](review/store.png) |
| [租户门店](review/index.html#finished/tenant) | 先选租户，再选该租户下的门店。换租户会清空原门店和地址 | [租户门店](review/tenant.png) |
| [供应商存放地](review/index.html#finished/supplier) | 装点猫已购买的餐桌可以继续放在福建石材厂仓库 | [供应商](review/supplier.png) |
| [租户其他地址](review/index.html#parts/tenant-other) | 未购买的配件可由五金厂专门预留，放在租户的临时存放点。选择「其他」填写省市区和详细地址 | [普通窗口](review/tenant-other.png) · [较矮窗口](review/manual-compact.png) |
| [供应商其他地址](review/index.html#parts/supplier-other) | 可选择已有货物存放地，也可选「其他」手填地址 | [手填地址](review/supplier-other.png) |

选择「未购买」时，仅登记已为装点猫专门预留的数量。入库数量为正整数，右上角预览该规格总库存的变化。确认保存后更新本页示例数量和最近一次入库信息。取消保留原数量。重置体验或刷新恢复示例数据。仅使用模拟商品、机构和地址，手填位置不写入任何机构档案。

## 复现

本目录单独构建。ReceiptDialog.vue 为弹框源码，locations.ts 为位置示例，scenarios.ts 为演示初值。ReceiptReview.vue 仅用于切换商品和核对模拟结果。复用 Vue 3、TDesign、AdminFormDialog、DecimalInput、项目省市区数据、原预览的商品图片与导航模板。交互稿内嵌依赖，打开时不请求业务接口。弹框使用并排的详情选择控件。高度较小时手填地址场景将数量和备注排在同一行。

使用该任务工作树根目录和锁文件对应的依赖执行以下命令。

```sh
node design-previews/supply-inventory/receipt/build.mjs
node design-previews/supply-inventory/receipt/render.mjs
```

[渲染环境与视口](review/render.json)记录 Chromium 版本、截图尺寸与像素比。截图由专用离线预览直接生成。效果图演示连续操作，预填链接从初始数量开始。
