# 037 · 顶栏品牌区设计稿

在本目录运行 `node build.mjs` 后打开生成的 `review/index.html` 查看离线对比。点选某一行或按 0–5，左右方向键切换版本，Esc 返回。展示用的门店、账户、菜单和查询条件不接入业务。标识本身不新增入口。

## 选定版本 · 02 毛绒头像

2026-12-15 选定 [02 完整顶栏](review/02.png) 与 [左上角局部](review/brand-02.png)。视觉基准为提交 `16fc11c5f3bf960eb43acc8a221e19578a3a0183` 的原图、[Brand.vue](Brand.vue) 中的 `version === 2`、共享样式、`src/pages/login/airy.png` 和 `package-lock.json`。复现条件见下文。其余四版保留作对照。

沿用登录页 20 号毛绒猫，头像宽 37px，右侧为原生文字“装点猫”。保留 64px 顶栏、88px 品牌区及门店切换和账号操作的位置。正式顶栏与 02 预览共用 [AdminBrand.vue](../../src/components/AdminBrand.vue)。

## 方案

| 版本 | 取材与处理 | 取舍 |
| --- | --- | --- |
| [01 原标猫头](review/01.png) | 裁取原 Logo 猫脸，加深外轮廓，右侧用深蓝实字 | 与原标最接近，细线较多 |
| [02 毛绒头像](review/02.png) | 从 20 号登录插画取同一只猫的头部 | 适合延续登录体验，细小绒面会随缩放减弱 |
| [03 探头招牌](review/03.png) | 使用原 Logo 衍生的探头猫，双爪搭在蓝底字标上 | 记忆点强，上下余量较少 |
| [04 蓝色线稿](review/04.png) | 按原 Logo 的蓝帽、眼圈、脸颊和轮廓重绘 SVG | 适合密集工作界面，简化原标色彩 |
| [05 扛锤半身](review/05.png) | 保留原 Logo 蓝帽、工装和锤子，用原生字重排蓝色字牌 | 角色完整度高，脸部较小 |

01、05 使用 `../login/art/logo.png`，02 使用 `../../src/pages/login/airy.png`，03 使用 `../login/art/peek.png`。SVG 只在展示组件内取景，不改原图。字标用 TDesign 原生字体变量，布局仅限标识。

## 复现

使用仓库锁定的 Vue 3、TDesign、Vite、Playwright。构建在内存里复用当前 AdminTopNav.vue 模板和样式，用 mock.ts 替换业务脚本，图标用本地 TDesign SVG。账号区保留选版时的姓氏头像以便核对原图。正式组件和认证模块不写入。完整顶栏下的列表片段仅作比例参照。

运行 `node render.mjs` 在离线 Chromium 151.0.7922.34、zh-CN、100% 缩放下复现。对 1024、1280、1745 × 860 三种窗口在 DPR 1 和 2 校验 64px 顶栏、88px 品牌区、身份区、箭头、右侧操作位置及方案切换。按 DPR 2 与以下原图逐张比对，不覆盖原图，`compare.png` 是六行总览，`01.png` 至 `05.png` 为 1280 × 224 顶栏上下文，`brand-01.png` 至 `brand-05.png` 为左侧 350 × 64 局部。
