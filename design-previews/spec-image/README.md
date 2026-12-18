# 056 供应商端规格图片上传草稿 · 第二版

打开 review/index.html 查看单层示例。以 review/index.html?mode=layered#layered 打开分层示例。两种示例独立加载，切换模式沿用现有清空和提示规则。重置回到新建时的空白表单。仅在内存演示，重新载入会清除本地选择。无真实上传、商品保存或接口请求。

- 基于 6a64724 的 src/pages/finished-stock/supply-chain/index.vue 创建规格弹窗，沿用 useFinishedStockSpecDialog 和原有样式。示例销售属性与图片来自本地模拟数据和 selection-grid 素材。
- 单层两列，分层三列。仅在拖拽手柄与输入框或选择框之间插入与控件等高的图片位。直接选图，悬停后替换或删除，点击缩略图预览。分层按每个属性值展示图片位，不需要额外选定图片属性。
- 仓库根目录运行 `node design-previews/spec-image/build.mjs` 生成离线 HTML，运行 `node design-previews/spec-image/render.mjs` 生成三张图并核对交互。Chromium 151.0.7922.34，1505 × 860，DPR 1.5，缩放 100%，另核对 1280 × 720 操作栏。
