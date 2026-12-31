# 数量入库 · 独立弹框设计稿

[成品现货](review/index.html#finished)　[配件](review/index.html#parts)　[分别选择供货方和存放单位](review/index.html#finished/separate)

[01 库存管理交互稿](../simple/review/index.html#finished)的详情入口与此页共用入库弹框。列表提供[五版多地点入库](../simple/review/inbound.html)，各地点分别勾选「已购买」「未购买」并填写数量。支持[已有地点和新增地点一起入库](../simple/review/receipt-mixed.png)，也支持[首次添加多个地点](../simple/review/receipt-first.png)。此页与详情页顶部保留单地点表单。首次打开[普通入库](review/fresh.png)、打开此前分享的 `#finished/manual` 和 `#parts/manual` 链接，或从商品列表再次入库时，「装点猫购买」和「存放位置」都由操作员选择。取消后可在「入库示例」中选择预填场景，下面的场景链接也可直接打开对应示例。

## 表单布局

选择「未购买」后显示警告和供货方，存放位置仍留空。[供货方上下间距](review/provider-spacing.png)以表单行边界计算，上下各 24px。选择「供应商」并在具体存放地选择「其他」，即可[手填省市区及地址](review/manual.png)。

表单各行沿用项目标准的 24px 纵向间距。选「其他」后，「详细位置」「省市区」「详细地址」之间的间距与其他行一致。必填提示使用原有预留空间。警告和[自动带出的地址](review/unpaid-warehouse.png)保留次级字号，可切换[成品现货](review/index.html#finished/unpaid-warehouse)和[配件](review/index.html#parts/unpaid-warehouse)查看。

备注可留空，使用与仓库管理相同的 TDesign 多行文本框。上限 200 个字符，右下角显示原生计数，输入或删除时高度随内容变化。模拟保存后的最近一次入库保留备注换行。

## 供货方与存放单位

选[未购买](review/unpaid.png)时，购买状态下方显示橙色警告，并要求选择供货方。选「已购买」时两者一起隐藏。供货方与存放单位都可以从以下两个页签中按名称搜索。

- [供应商](review/provider-options.png)排在前面，列出平台外的供应商。
- [租户](review/tenant-options.png)列出平台内的城市合伙人门店、成品现货供应商、大板供应商。每个名称旁标注租户类型。三类租户均可供货和存放商品。

存放位置选「装点猫仓库」或「装点猫门店」时，直接选具体仓库或门店。选「供应商」时，在[详细位置](review/storage-options.png)左侧选择单位，右侧选择该单位下的门店或货物存放地。选择「其他」可手填省市区和详细地址。

如果已经选择供货方，选「供应商」后会带出实际单位名称。切换页签查看选项不会改动已选单位。更换供货方后，自动带出的单位会跟随变化，旧地点及地址清空。若[手动选择其他存放单位](review/different-provider.png)，其地点和地址保留。

## 体验路径

| 场景 | 核对内容 | 效果图 |
| --- | --- | --- |
| [空白表单](review/index.html) | 购买状态和存放位置均手动选择，数量按当前规格的单位填写 | [初始](review/empty.png) · [必填提示](review/required.png) |
| [平台外供应商](review/index.html#finished/supplier-here) | 福建石材厂单独预留的餐桌放在该厂仓库 | [供应商供货并存放](review/supplier-here.png) |
| [城市合伙人门店](review/index.html#finished/tenant-here) | 悦居家居供货，货物存放在泉州东海店 | [租户门店](review/tenant-here.png) |
| [成品现货供应商](review/index.html#finished/tenant-furniture) | 森木家具供货，餐桌存放在南安成品仓 | [成品仓](review/tenant-furniture.png) |
| [大板供应商](review/index.html#finished/tenant-slab) | 南安石业供货，餐桌存放在水头一号仓 | [存放地](review/tenant-slab.png) |
| [分开选择供货与存放单位](review/index.html#finished/separate) | 南安石业供货，餐桌存放在悦居家居的晋江万达店 | [两家单位](review/separate.png) |
| [装点猫仓库](review/index.html#finished/warehouse) | 选装点猫中心仓或厦门周转仓，核对地址 | [仓库](review/warehouse.png) |
| [装点猫门店](review/index.html#finished/store) | 从泉州旗舰店切换到厦门湖里店，地址跟随 | [门店](review/store.png) |
| [已购买，存放在租户门店](review/index.html#finished/tenant) | 直接选择租户和门店。换租户会清空原门店和地址 | [租户门店](review/tenant.png) |
| [已购买，存放在供应商仓库](review/index.html#finished/supplier) | 选择福建石材厂仓库，查看地址与备注 | [供应商](review/supplier.png) |
| [租户其他地址](review/index.html#parts/tenant-other) | 五金厂预留配件，存放在租户的临时存放点。选「其他」填写省市区和详细地址 | [普通窗口](review/tenant-other.png) · [较矮窗口](review/manual-compact.png) |
| [供应商其他地址](review/index.html#parts/supplier-other) | 选择已有货物存放地，或选「其他」手填地址 | [手填地址](review/supplier-other.png) |

选择「未购买」时，仅登记已为装点猫专门预留的数量。入库数量框只填正整数，右上角保留计量单位并预览该规格总库存的变化。确认保存后更新本页示例数量和最近一次入库信息。取消保留原数量。重置体验或刷新恢复示例数据。仅使用模拟商品、机构和地址，手填位置不写入任何机构档案。

## 复现

本目录单独构建。ReceiptDialog.vue 为弹框源码，OrganisationSelect.vue 为两个字段共用的单位选择器，locations.ts 为位置示例，scenarios.ts 为演示初值。ReceiptReview.vue 仅用于切换商品和核对模拟结果。复用 Vue 3、TDesign、AdminFormDialog、DecimalInput、项目省市区数据、原预览的商品图片与导航模板。交互稿内嵌依赖，打开时不请求业务接口。弹框使用并排的详情选择控件。高度较小时手填地址场景将数量和备注排在同一行。

使用该任务工作树根目录和锁文件对应的依赖执行以下命令。

```sh
node design-previews/supply-inventory/receipt/build.mjs
node design-previews/supply-inventory/receipt/render.mjs
```

[渲染环境与视口](review/render.json)记录 Chromium 版本、截图尺寸与像素比。截图由专用离线预览直接生成。效果图演示连续操作，预填链接从初始数量开始。
