# 052 · 订单详情 12 号修订一

用户选定的 12 号基准保存在 f47f5b2eabe5b059854ad65c74a33b02e4c9b149 的 design-previews/order-detail/v3，原入口 review/preview.html#12，基准图 review/12-complex.png、12-simple.png、12-custom.png。保留该提交的 v2、v3、Shell.vue、src、package-lock.json 及相关样例图片和字体图标依赖。旧版可在 v3 目录 node build.mjs、node render.mjs 复现。

本版在 v12-r1 目录打开 review/preview.html。通过返回列表切换两笔模拟订单，或以 ?order=2 进入第二笔。两者首件自动选中，界面和行为共用。商品清单支持鼠标整行选择和上下键切换，选中项持续显示。窄屏将单价合并到商品信息内。物流和整单记录按订单查看，商品发货信息按商品行归集数量。预览只使用样例，未接业务接口。

用项目锁定的前端依赖执行 node build.mjs、node render.mjs。专用 Chromium 151.0.7922.34，1745 × 860，DPR 1，100% 缩放，另测 1440、1280、1100 宽度。12-order 和 12-custom 为首件选中，12-hover 为悬停第二行，12-batches 为分批发货，12-logistics 为展开物流，12-service 为售后。
