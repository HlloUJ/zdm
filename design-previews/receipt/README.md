# 059 登记收款 · 01 分栏弹框

已选方向为 01。选版原稿与五版对比均保存在本地提交 a459d4692e93f05ddd3062d57f6cdfe3a4240b1d 的 design-previews/receipt 下，包括原始 OrderSummary.vue、Payment.vue、Preview.vue、layout.css、data.ts、main.ts、review/01.png 和 review/01.html。当前修订沿用分栏，收款部分使用 ReceiptDialog.vue。02 至 05 不参与本轮修改或选型。

打开 [01 交互预览](review/index.html)，同目录保留 receipt.js、receipt.css。首次展示 [两笔收款](review/01.png)。点击取消，在第二张订单的「操作 → 登记收款」打开空白单笔表单，再点「查看明细」核对 [14 款商品](review/01-goods.png)。关闭后不保留操作。凭证和备注按本次登记合用一组，最多 5 张图片和 200 个字符。凭证使用本地临时预览地址，无真实上传或账务写入。

- 第一张订单总金额 12,860 元，已收 3,000 元。演示微信定金 3,000 元、银行转账进度款 2,000 元，合计 5,000 元。将第二笔改为 6,860 元可收齐，改为 6,860.01 元可看 [超额提示](review/01-error.png)。金额累计按分比较。超额时显示具体差额，提交失败调用公共表单提示并定位首错。
- 每笔创建时取本机当前时间，显示到分钟并允许单独编辑。截图上的时间随渲染时刻变化。
- 按当前门店可选款项 ID 去重，本次登记最多增加到可选数量，改选或移除后释放。data.ts 模拟了门店 4 个可用配置，不读取真实配置，不限制其他登记。实际列表未提供收货地址，地址为核单样例。
- 专用构建只在编译时对 SalesOrderList 注入模拟收款事件和插槽。复用 AdminFormDialog、DecimalInput、TDesign、项目公共样式、字体栈、图标、表单反馈。凭证使用 TDesign 多图组件。除登记收款之外，筛选、详情与后台导航仅作背景。

## 复现

仓库 package-lock.json 的 SHA-256 为 711dfac8f1a78609017af752d8938cdfda268a11f024730f32a96ca7c0e07243。使用锁定依赖和 Playwright Chromium 151.0.7922.34，100% 缩放、DPR 1，图稿 1440 × 900 CSS 像素，另检查 1366 × 768、1280 × 630。展示专用入口在工作区根目录运行。

```sh
node design-previews/receipt/build.mjs
node design-previews/receipt/render.mjs
```
