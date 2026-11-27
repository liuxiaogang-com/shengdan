# shengdan

用手势点亮圣诞树。基于 Three.js、MediaPipe 和 TypeScript 的浏览器端 3D 圣诞互动体验，支持摄像头手势识别，也可以使用鼠标或触屏体验。

## 直接体验（无需安装）

打开 [shengdan.liuxiaogang.com](https://shengdan.liuxiaogang.com) 即可体验。**即使电脑没有 Node.js、npm、Python 等开发环境，也不需要下载源码、安装依赖或自行部署。** 手机和电脑都可以通过浏览器访问。

点击「开启摄像头」并允许访问，即可使用手势互动；不想使用摄像头时，选择预览模式，用鼠标或触屏操作。

**通过 AI / agent 体验时，请让它使用系统默认浏览器打开网址。** agent 内置浏览器或应用内预览窗口可能受摄像头权限、设备访问等限制，出现页面能打开但摄像头无法启动的情况。如果没有弹出授权提示或启动失败，请复制网址到系统默认浏览器中打开，并允许摄像头访问。

只有需要修改代码或自行部署时，才需要按下面的步骤准备本地开发环境。

## 功能

- 粒子圣诞树与星云切换、指尖星光拖尾、树顶点亮与庆祝特效。
- 经典红金、冰雪极光、香槟星辰三种主题。
- 手势旋转与缩放视角，支持双手缩放。
- 无摄像头预览模式：桌面拖拽旋转、滚轮缩放；手机单指旋转、双指缩放。
- 合成音效、手势提示、摄像头预览和隐藏界面的纯净模式。
- 识别模型与 WASM 资源优先从本站加载，并通过浏览器 CacheStorage 缓存。

## 本地开发

本项目是纯前端项目，开发需要 Node.js 22 和 npm，不需要 Python、数据库或后端服务。以下克隆命令还需要 Git；也可以下载仓库源码 ZIP，解压后在项目根目录打开终端。

先检查开发环境：

```bash
node --version
npm --version
```

若命令不存在，请先安装 Node.js 22（包含 npm）。如果只是想看效果，直接访问上面的在线体验地址即可。

获取源码并启动开发服务器：

```bash
git clone https://github.com/liuxiaogang-com/shengdan.git
cd shengdan
npm ci
npm run dev
```

如果已经下载或克隆了源码，只需在项目根目录执行 `npm ci` 和 `npm run dev`，无需重复克隆。

打开终端显示的本地地址，默认是 `http://localhost:5173`。修改 `src/` 下的代码后，Vite 会自动更新页面；在终端按 `Ctrl+C` 停止服务。

### 使用 agent 协助开发

将仓库目录交给 agent，并说明需要修改的功能。agent 应先阅读本 README 和 `package.json`，检查 Node.js 与 npm 是否可用，再运行 `npm ci` 安装依赖、`npm run dev` 启动预览。修改完成后，运行 `npm run build` 做类型检查与生产构建验证。

如果用户只是想体验效果，或本地没有开发环境且不打算进行开发，**应使用系统默认浏览器打开 [在线体验](https://shengdan.liuxiaogang.com)**，无需安装开发工具。不要仅在 agent 内置浏览器中打开页面后就让用户在那里开启摄像头；若无法调用系统默认浏览器，应提供网址并请用户手动打开。

本地开发后的摄像头验收也应在系统默认浏览器中打开本地地址，由用户授权并实际操作。agent 内置浏览器中的摄像头启动失败，不能单独作为项目摄像头功能异常的判断依据。

## 手势操作

| 手势 | 效果 |
| --- | --- |
| 握拳 | 聚拢成圣诞树 |
| 张开手掌 | 散开成星云 |
| 竖起食指 | 指尖星光画笔 |
| 剪刀手 | 切换主题 |
| 竖起大拇指 | 点亮树顶并触发庆祝特效 |
| 移动手掌、调整远近 | 旋转视角、推拉镜头 |
| 双手拉开或靠拢 | 缩放视角 |

双击场景可重置视角。保持手部完整进入画面，并提供充足光线，有助于识别稳定。

## 构建与部署

```bash
npm run build
npm run preview
```

`build` 先执行 TypeScript 检查，再由 Vite 输出到 `dist/`；`preview` 用于本地检查构建结果。项目目前没有单独的 lint 或单元测试命令。

将 `dist/` 内容部署到静态站点的域名根目录，并启用 HTTPS。当前模型路径使用 `/models/` 和 `/wasm/`，直接部署到 `/shengdan/` 等子路径前需要调整资源路径及 Vite 的 base 配置。摄像头需要安全上下文（HTTPS 或 localhost），不支持直接双击 HTML 文件运行。

## 项目结构

```text
src/
  main.ts                 页面交互与应用入口
  scene/ChristmasScene.ts Three.js 场景与粒子动画
  vision/HandTracker.ts   摄像头与手势识别
  vision/ModelCache.ts    模型与 WASM 加载、缓存
  audio/SoundFX.ts        Web Audio 合成音效
  types.ts                类型和主题配置
  icons.ts                SVG 图标
  style.css               页面样式
public/
  models/                 手势识别模型
  wasm/                   MediaPipe 运行资源
```

源码、依赖锁文件和运行所需的模型、WASM 纳入 Git。`node_modules/`、`dist/`、`dist.zip`、本地环境文件及未使用的 WASM module 变体不纳入版本管理。

## 数据与外部请求

摄像头画面在浏览器内用于手势推理，当前代码不上传摄像头画面，也不请求麦克风权限。页面会向 `https://go.liuxiaogang.com/ai-shengdan` 发送访问和开始体验事件；相关代码位于 `src/main.ts` 的 `trackHit`。

页面字体来自 Google Fonts。本地识别资源不可用时，会回退到 jsDelivr 和 Google Storage 下载 MediaPipe 资源，因此首次加载或回退加载可能需要网络连接。

## 作者

[LXG](https://github.com/liuxiaogang-com)

## 授权

本项目原创代码采用 [MIT License](LICENSE)，版权归属 `Copyright (c) 2026 LXG`。允许使用、修改、分发和商用，需保留版权声明与许可证。

第三方依赖、MediaPipe 模型及 WASM 资源遵循各自的许可证，不因本项目的 MIT 授权而改变。
