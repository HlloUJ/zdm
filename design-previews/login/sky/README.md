# 18 浅蓝毛绒

沿用 17 的毛绒猫、锤子、地毯、石材小样、茶几、沙发、后方小桌、摆件和灯。去掉围巾、墙面和地板，参考 02 使用连续浅蓝底与深蓝标题。左上字标为 83 × 30，保留副标题，字号为 14px。由 17 插画和 02 色彩参考生成的独立素材保存在 sky.png。横向空间增加时只延展左侧留白，窄屏将表单移到图下。

在 design-previews/login 目录运行 `node build.mjs --sky`，打开 `review/18.html`。此独立预览只使用 LoginForm.vue 的本地模拟行为，使用虚构手机号与六位数字，不调用认证或短信接口。

运行 `node sky/render.mjs` 检查布局和模拟操作。使用项目锁定的 Vue 3、TDesign、Playwright Chromium，简体中文，DPR 1，100% 缩放。空表单初始态的 1184 × 860、1745 × 860、390 × 844 三张图分别是 review/18.png、review/wide-18.png、review/mobile-18.png。
