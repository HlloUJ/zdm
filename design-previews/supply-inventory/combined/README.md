# 074 库存管理 01 与购买变更 02 整合稿

[打开完整交互稿](review/index.html)　[成品现货](review/index.html#finished)　[配件](review/index.html#parts)

从列表点「详情」，在「库存分布」里点某条明细的「购买变更」。弹框读取这条明细的商品、规格、地点、购买状态和库存。关闭弹框回到原详情。可从原列表试用分栏入库，也可在地点明细试用入库、出库、调拨和盘点。数据只保留在当前页面，刷新即可还原。

| 查看位置 | 可试操作 | 效果图 |
| --- | --- | --- |
| [成品现货列表](review/index.html#finished) | 岩板圆餐桌第一行点「入库」，切换地点填写数量 | [列表](review/list.png)　[分栏入库](review/receipt.png) |
| [库存分布](review/index.html#finished/299661244026/locations) | 查看 3 处地点和 4 条明细 | [详情](review/detail.png) |
| [已购买转未购买](review/index.html#finished/299661244026/change-0) | 装点猫中心仓，选福建石材厂，填 5 张 | [填写后](review/purchase.png)　[窄屏](review/narrow.png) |
| [未购买转已购买](review/index.html#finished/299661244026/change-3) | 福建石材厂仓库，最多可转 20 张 | [填写后](review/paid.png) |
| [配件购买变更](review/index.html#parts/299663455306/change-0) | 岩板餐桌底座，从「租户」选择森木家具 | [配件](review/parts.png) |

## 两份定稿怎样衔接

- 保留 [01 的列表和详情](../simple/review/index.html)以及 16 分栏入库，取自 `e0e3153a`。在库存明细上直接使用 [02 定稿](../purchase-change/review/index.html#02/unpaid)的上下分区弹框，取自 `5fd1078f`。独立预览和整合预览共用同一个 02 弹框，01 原预览保持不变。
- 变更数量仅接受大于 0 的整数，输入或粘贴非法内容时保留原值，以所点明细的总库存为上限。01 示例的中心仓有 8 张，锁定 2 张，可售 6 张，最多可变更 8 张。02 单独展示时同一地点用了 22 张。转未购买需选择供应商或租户并核对预留提示。两个方向都能填写 200 字以内的备注，填写数量后不出现试算区。
- 模拟保存只调整同一地点的购买状态。先转未锁定的部分，再带上相应的预留。福建石材厂仓库未购买 20 张，锁定 2 张，先转 19 张，剩余的 1 张仍锁定。再转最后 1 张，原订单预留不变。可在当前页面切到「锁定订单」和「库存变动记录」核对结果。

## 展示源码与复现

[入口](main.ts)复用 [01 列表](../simple/StockList.vue)、[02 弹框](../purchase-change/PurchaseDialog.vue)和[本地模拟变更](change.ts)。预览不连接后台服务。依赖沿用仓库的 package-lock.json。用仓库根目录的以下命令构建独立 HTML 并从文件直接渲染。

```sh
node design-previews/supply-inventory/simple/build.mjs --combined
node design-previews/supply-inventory/combined/render.mjs
```

[渲染记录](review/render.json)包含浏览器版本、各图视口和缩放信息。[渲染脚本](render.mjs)另检查 1184 × 860、1280 × 632 和 390 × 844 下的弹框。所有图片均由离线预览直接生成。
