# 18 浅蓝毛绒

沿用 17 的毛绒猫、锤子、地毯、石材小样、茶几、沙发、后方小桌、摆件和灯。去掉围巾、墙面和地板，参考 02 使用连续浅蓝底与深蓝标题。左上字标为 83 × 30，保留副标题，字号为 14px。由 17 插画和 02 色彩参考生成的独立素材保存在 sky.png。横向空间增加时只延展左侧留白，窄屏将表单移到图下。

在 design-previews/login 目录运行 `node build.mjs --sky`，打开 `review/18.html`。此独立预览只使用 LoginForm.vue 的本地模拟行为，使用虚构手机号与六位数字，不调用认证或短信接口。

运行 `node sky/render.mjs` 检查布局和模拟操作。使用项目锁定的 Vue 3、TDesign、Playwright Chromium，简体中文，DPR 1，100% 缩放。空表单初始态的 1184 × 860、1745 × 860、390 × 844 三张图分别是 review/18.png、review/wide-18.png、review/mobile-18.png。

## 19 浅蓝橱窗

在 design-previews/login 目录运行 `node build.mjs --airy` 和 `node sky/render.mjs --airy`，打开 `review/19.html`。以 `290477a` 的 19 号为准。正式页和此预览共用 `src/pages/login/SkyLoginScene.vue` 与同目录的 `airy.png`。预览通过插槽挂载本地模拟表单，正式页沿用原登录表单与真实登录事件。小台灯移到猫左侧，右边降低家具高度，保留黄色单人椅、石材茶几、小桌、摆件和三块石材样品。原 18 的图稿与入口仍可用。

1184 × 860 下，标题和表单的位置与 02 一致。两行深蓝标题均用 TDesign 的 headline-large，36px、字重 600、行高 44px，标题间距 8px。字标沿用 18 的 83 × 30 蓝底外框。19 单独使用 18px、字重 600 的原生白色文字，字距 5px，按设备分辨率直接排版。原 Logo 文件保留不变。窄屏两行标题均用 headline-medium。主图为 review/19.png，1745 × 860 与 390 × 844 对照图为 review/wide-19.png 和 review/mobile-19.png。

## 20 宽屏间距定稿

正式登录页与 20 号共用 SkyLoginScene.vue 的宽屏布局。原稿为 `c7eb6b1` 的 `review/wide-20.png`。19 号间距和方向键切换仅用于离线对照。

在 design-previews/login 运行 `node build.mjs --compact`、`node sky/render.mjs --compact`。打开 review/20.html，焦点在表单外时按左方向键查看 19，按右方向键回到 20。两版共享登录场景和离线模拟表单。

1745 × 860 下，字标和表单右移 40px，画面左移 100px，基准为 review/wide-20.png。其余尺寸按宽屏多余空间自适应。1184 × 860 和 390 × 844 复用 19 原图逐字节校验。渲染沿用 19 号环境，Chromium 151.0.7922.34，简体中文，DPR 1，100% 缩放，空表单、无焦点和倒计时。
