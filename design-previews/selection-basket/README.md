# 036 选品清单方案 01 调整版

采用 [64 像素缩略图版](review/01.png)，对应 [独立预览](review/preview.html#01) 与 [方案对比](review/index.html#01)。原选品清单每行 64 × 64 CSS 像素主图，保留这一尺寸。旧版大图参见 [首次出稿](review/01-v1.png) 和 basket-v1.css。

使用 Chromium 151.0.7922.34，1745 × 860 CSS 像素，缩放 100%，DPR 1。默认选中成品现货，共 3 件成品、7 件配件。图片、名称与价格取自同目录上一级的 selection-grid 样例，部分配件为模拟款式。仅模拟类型切换、移除和数量变化，无真实读写。

入口 main.ts 加载 Preview.vue 及 basket.css，使用仓库锁定的 Vue、TDesign、图标、字体、AdminPagination 和选品中心公共样式。选版时的项目依赖与共享样式见 09082b9。在当前目录运行 node build.mjs 和 node render.mjs 01 可重建独立预览和选定图。
