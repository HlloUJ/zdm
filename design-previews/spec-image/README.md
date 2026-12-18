# 056 供应商端规格图片上传草稿

直接打开 review/index.html，可在单层、分层之间切换。仅本地模拟，刷新即恢复示例，未接入任何业务接口。表单布局沿用供应商端 920px 弹窗。为方便对照，两个模式各自保留示例。预览仅演示图片相关交互。

- 单层使用餐桌示例，每行一张。分层使用桌腿示例，勾选款式或高度后按属性值上传。
- 点击空框选图，悬停已上传图片可替换或删除，点击缩略图预览。图片位为 52px，区别于商品主图控件。裁剪、AI 作图不在本稿内。
- 使用项目 Vue 3、TDesign、AdminDialog、AdminMediaPreviewDialog 和 selection-grid 示例素材。基础版本 6a64724。
- 仓库根目录运行 `node design-previews/spec-image/build.mjs` 生成离线 HTML，再运行 `node design-previews/spec-image/render.mjs` 生成单层、悬停和分层三张图并核对交互。Chromium 151.0.7922.34，1032 × 922，DPR 1.5，缩放 100%，另核对 1280 × 720 操作栏。
