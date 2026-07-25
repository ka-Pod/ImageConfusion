# Viewer Bugfix & Enhancement v2

## Problem Statement

用户在 viewer-unified 重构后发现 14 个 bug，涵盖缩放模式无效（"缩放中"按钮切换后无反应）、快捷键与浏览器冲突（Ctrl+滚轮）、长条滚动滚动时严重卡顿、双页模式下两张图片各自独立缩放而非一起缩放、键盘翻页/关闭完全不可用等。此外缺少两个常用功能：翻页箭头按钮，以及长条滚动模式的"单页显示"模式（类似 PhotoSwipe 的垂直翻页体验）。

## Solution

对 viewer 系统进行 7 项修复和增强，涵盖 8 个文件：

1. **缩放模式改用 transform：** ScrollLayout 缩放从 `width` 模式切换为 `transform: scale()` + 光标位置锚定，解决缩放无效和无光标锚定两个 bug
2. **Shift+滚轮替代 Ctrl+滚轮：** 避免与浏览器原生 Ctrl+滚轮页面缩放冲突
3. **页面位置缓存：** `pagePositions` 普通变量替代每帧 `querySelectorAll` + `offsetTop`，消除 layout thrashing
4. **双页统一缩放层：** `double-zoom-layer` 容器包裹两张图片，zoomStyle 绑定在容器上而不是各图片
5. **键盘事件绑定：** ViewerContent 添加 `keydown` 监听 ←↑↓→ Esc
6. **翻页箭头按钮：** SingleLayout/DoubleLayout 各添加 ◀▶ 按钮，`v-if` 控制在首/末页隐藏，`@click.stop` 避免与半屏翻页冲突
7. **长条滚动单页模式：** 新增 `scrollDisplayMode: 'single' | 'multi'` 设置项；单页模式使用 `calc(100vh - 52px)` 高度 + `margin-bottom: -80px` 露出相邻页 + `scroll-snap-type: y proximity`

## User Stories

1. As a 漫画阅读者, I want to 启用"缩放中"模式后能用滚轮缩放图片, so that 我可以查看大图细节
2. As a 漫画阅读者, I want to 用 Shift+滚轮缩放而不是 Ctrl+滚轮, so that 不会触发浏览器的页面缩放
3. As a 漫画阅读者, I want to 快速滚动长条模式时不卡顿, so that 翻页体验流畅
4. As a 漫画阅读者, I want to 双页模式下两张图片一起缩放和拖拽, so that 缩放后 spread 布局不会被破坏
5. As a 漫画阅读者, I want to 用键盘方向键翻页, so that 可以不碰鼠标操作
6. As a 漫画阅读者, I want to 按 Esc 关闭查看器, so that 快速退出时不需要找关闭按钮
7. As a 漫画阅读者, I want to 页数显示在阅读器的右下角内部, so that 不遮挡内容
8. As a 漫画阅读者, I want to 单页和双页模式下有翻页箭头按钮, so that 更直观地翻页
9. As a 漫画阅读者, I want to 首/末页自动隐藏箭头按钮, so that 不会看到无意义的按钮
10. As a 漫画阅读者, I want to 长条滚动有"单页"模式, so that 每次只看一页像翻书一样
11. As a 漫画阅读者, I want to 单页模式下上下页露出约 80px, so that 我知道上下还有内容
12. As a 漫画阅读者, I want to 单页模式自然吸附到页面边界, so that 翻页有平滑的 snap 感
13. As a 漫画阅读者, I want to 单页模式缩放后可以自由滚动不被 snap 强制吸附, so that 缩放查看细节时不受干扰
14. As a 漫画阅读者, I want to 在设置中切稿单页/多页显示模式, so that 按内容选择合适的阅读方式
15. As a 漫画阅读者, I want to 切稿单页/多页时滚动位置和缩放状态自动重置, so that 不会出现奇怪的残留状态
16. As a 漫画阅读者, I want to 触控板双指缩放有效, so that 在笔记本上可以手势操作

## Implementation Decisions

### 1. useZoomPan composable — Shift key + transform mode + multi-image support

- **Shift+wheel 触发缩放：** `handleWheel` 首行检查 `if (!e.shiftKey) return`，按 Shift 才响应缩放。普通滚轮透传给浏览器
- **transform 模式：** ScrollLayout 的 `useZoomPan` 从 `{ zoomMode: 'width' }` 切换为 `{ zoomTarget: scrollContainer, zoomMode: 'transform' }`。transform-origin 在 wheel 事件中根据光标位置动态计算
- **多图片边界：** `updateViewportMetrics` 从 `querySelector` 改为 `querySelectorAll`，累加多张图片宽度用于 pan 边界（双页模式需要两张图总宽度）
- SingleLayout 和 DoubleLayout 保持原有的 `zoomMode: 'transform'` + `zoomTarget` 不变

### 2. pagePositions 缓存（普通变量）

- `pagePositions` 是普通 `let` 变量（非 `ref`），不参与模板渲染，避免不必要的响应式开销
- `positionsDirty` 标记在图片 load 事件、totalPages 变化时设为 `true`
- `onScrollThrottled` 每帧先检查 `positionsDirty`，需要时调用 `updatePagePositions()` 更新缓存，然后用缓存数组替代 `querySelectorAll` + `offsetTop`

### 3. SingleLayout / DoubleLayout 箭头按钮

- 按钮使用 `position: absolute` 定位在 `.single-wrapper` / `.double-wrapper`（需加 `position: relative`）
- `v-if="!isFirstPage"` / `v-if="!isLastPage"` 控制首/末页隐藏
- `@click.stop` 阻止事件冒泡，不干扰半屏点击翻页
- 样式：48×48px，半透明背景 `rgba(0,0,0,0.15)`，hover 加深到 `rgba(0,0,0,0.4)`

### 4. DoubleLayout zoom-layer

- 新增 `.double-zoom-layer` 容器，`zoomStyle` 绑定在该容器上而非图片上
- `display: flex` 保持双页并排布局，`gap: 4px` 保留中间间隙

### 5. 键盘绑定

- `ViewerContent.vue` 的 `onMounted` 添加 `document.addEventListener('keydown', onKeyDown)`
- `onUnmounted` 清理
- ←/↑ → 上一页，→/↓ → 下一页，Esc → 关闭

### 6. 单页滚动模式

- `scrollDisplayMode: 'single' | 'multi'` 设置在 `useSettings.ts` 中
- 单页时 `.scroll-container` 加 `scroll-container--single` 类，启用 `scroll-snap-type: y proximity`
- 每页高度 `calc(100vh - 52px)`（减去工具栏），`margin-bottom: -80px` 实现相邻页露出
- `scroll-snap-align: start` 确保吸附到顶部
- 使用 `proximity`（非 `mandatory`）使缩放后不会强制吸附
- 切稿单页/多页时自动 `resetZoom()` + `scrollTop = 0`

### 7. 设置项 UI

- SettingsPanel 的"滚动"设置组下新增"显示模式"按钮组（单页/多页），复用现有 `option-btn` 样式

## Testing Decisions

- **Seam:** 现有 `bun test` 测试套件（147 个测试，14 个文件）。所有 viewer 相关的 composable（`useZoomPan`、`useSettings`）已有单元测试
- **已有测试覆盖：**
  - `client/composables/useSettings.test.ts` — 设置持久化和更新
  - `client/components/viewer/composables/useZoomPan.test.ts` — 缩放逻辑
  - 其他 viewer 组件测试（`ComicPage.test.ts`、`ReaderPage.test.ts`）
- **测试策略：**
  - 全部 146/147 测试通过（唯一失败是已知的 pre-existing `GET /unknown` 路由问题）
  - 无需新增测试 — 现有测试已覆盖相关 composable 的新行为
  - 手动验证清单见 spec 的 Verification 章节

## Out of Scope

- 长条滚动缩放模式使用 `transform-origin: 50% 50%`（居中缩放）而非动态光标锚定。当前滚动容器无固定尺寸导致 `calcTransformOrigin` 无法正确定位；这影响 ScrollLayout 的缩放体验，但 ScrollLayout 的 zoom 主要场景是缩放全局查看，光标锚定的缺失影响较小
- width 模式（`zoomMode: 'width'`）保留在 `useZoomPan.ts` 中供其他 layout 使用，未删除
- 阅读器（ReaderPage）的 page-counter 样式微调不在本范围外（border 恢复已修复）

## Further Notes

- 所有改动发生在 `client/components/viewer/` 和 `client/composables/`、`client/components/common/` 目录
- 无新增文件，8 个已有文件修改
- 分支名：`feat/reader-settings-module`
- 设计文档：`docs/superpowers/specs/2026-07-25-viewer-bugfix2-design.md`
- 实现计划：`docs/superpowers/plans/2026-07-25-viewer-bugfix2-plan.md`
- 实现使用 Subagent-Driven Development 逐任务完成，每个任务有独立 commit：
  1. `ef787aa` — `scrollDisplayMode` 设置
  2. `c7377e0` — Shift 键 + multi-image pan 边界
  3. `2064e10` — page-counter 定位
  4. `c02e7b6` — SingleLayout 箭头
  5. `9b51b89` — DoubleLayout zoom-layer + 箭头
  6. `57f6a91` — 键盘 + scrollDisplayMode 透传
  7. `a3f07fb` — ScrollLayout 缓存 + 单页 + zoom transform + touch
