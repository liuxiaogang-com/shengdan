# shengdan

用手势点亮圣诞树。基于 Three.js、MediaPipe 和 TypeScript 的浏览器端 3D 圣诞互动体验，支持摄像头手势识别，也可以使用鼠标或触屏体验。

项目网址：[shengdan.liuxiaogang.com](https://shengdan.liuxiaogang.com)

## 功能

- 粒子圣诞树与星云切换、指尖星光拖尾、树顶点亮与庆祝特效。
- 经典红金、冰雪极光、香槟星辰三种主题。
- 手势旋转与缩放视角，支持双手缩放。
- 无摄像头预览模式：桌面拖拽旋转、滚轮缩放；手机单指旋转、双指缩放。
- 合成音效、手势提示、摄像头预览和隐藏界面的纯净模式。
- 识别模型与 WASM 资源优先从本站加载，并通过浏览器 CacheStorage 缓存。

## 本地运行

需要 Node.js 22 和 npm。

```bash
git clone https://github.com/liuxiaogang-com/shengdan.git
cd shengdan
npm ci
npm run dev
```

打开终端显示的本地地址，默认是 `http://localhost:5173`。点击「开启摄像头」并允许访问，或选择预览模式。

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
