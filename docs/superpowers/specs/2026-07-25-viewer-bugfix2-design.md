# Viewer Bugfix & Enhancement Design (v2)

Date: 2026-07-25

**Goal:** Fix 10+ bugs in the viewer system and add scroll-mode "single page" mode + arrow overlay buttons.

**Architecture:** All fixes are scoped to existing files. Scroll-mode zoom uses `transform: scale()` with cursor anchoring (not width change). Single-page scroll mode uses `scroll-snap-type: y proximity`. Arrow buttons are inline overlays in SingleLayout/DoubleLayout.

---

## 1. Bug List

| # | Bug | Root Cause | File |
|---|-----|-----------|------|
| 1 | "缩放中"模式无效 | `useZoomPan` width mode 无 `zoomTarget` → `handleWheel` 提前返回 | `useZoomPan.ts` |
| 2 | Ctrl+滚轮与浏览器冲突 | 浏览器 Ctrl+滚轮 = 页面缩放 | `useZoomPan.ts` |
| 3 | 长条滚动卡顿 | `onScrollThrottled` 每帧 `querySelectorAll` + `offsetTop` | `ScrollLayout.vue` |
| 4 | 双页各自缩放 | `zoomStyle` 绑在各图片非容器 | `DoubleLayout.vue` |
| 5 | 键盘操作无效 | 缺键盘事件绑定 | `ViewerContent.vue` |
| 6 | page-counter 位置不对 | `position: fixed` 定位太偏 | `ComicPage.vue` |
| 7 | 缺少翻页箭头 | 未实现 | `SingleLayout.vue`, `DoubleLayout.vue` |
| 8 | 长条滚动新增"单页"模式 | 新增功能 | `ScrollLayout.vue`, `useSettings.ts`, `SettingsPanel.vue` |
| 9 | 长条缩放无光标锚定 | width 模式左上角缩放，体验差 | `useZoomPan.ts` → ScrollLayout 切换为 transform 缩放 |
| 10 | 单页模式高度未减工具栏 | 100vh 应改为 calc(100vh - 52px) | `ScrollLayout.vue` |
| 11 | scroll-snap 与缩放冲突 | mandatory 在缩放时强制整页吸附 | `ScrollLayout.vue` → 改用 proximity |
| 12 | 翻页箭头无首尾禁用态 | 首页/末页箭头应禁用 | `SingleLayout.vue`, `DoubleLayout.vue` |
| 13 | 单页/多页切换无状态重置 | 切换时 scrollTop 和 zoom 未重置 | `ScrollLayout.vue` |
| 14 | 触控板双指缩放未绑定 | ScrollLayout 缺 touch 事件绑定 | `ScrollLayout.vue` |

---

## 2. Bug Fix Details

### Bug 1 + Bug 9: 滚动模式缩放改用 transform（解决无效 + 缺少光标锚定）

**核心变更：** 滚动模式下"缩放中"不再使用 width 模式，改用 `transform: scale()` + 光标锚定。

原来 `ScrollLayout` 用 `useZoomPan({ zoomMode: 'width' })` 有两个问题：
1. 没有 `zoomTarget` → `handleWheel` 直接返回（Bug 1）
2. width 模式修改图片宽度从左上角开始，光标指向偏离（Bug 9）

**修复：** 在缩放模式下，每页图片包裹一个 `.zoom-wrapper`，应用 `transform: scale()` 并动态设置 `transform-origin`。

```typescript
// ScrollLayout 中 zoomMode 时切换 useZoomPan 模式
const zoomTransform = ref('')
const zoomOrigin = ref('50% 50%')

const zoomTargetRef = ref<HTMLElement | null>(null)

// 缩放模式下用 transform 缩放，zoomTarget 设为 scroll-container
// 这样 handleWheel 可以计算光标位置
const { handleWheel: zoomHandler, zoomLevel, resetZoom } = useZoomPan({
  zoomTarget: scrollContainer,   // 设为容器，用于取 getBoundingClientRect
  zoomMode: 'transform',         // 使用 transform 模式
})
```

在模板中：

```vue
<template v-for="i in totalPages" :key="i">
  <div
    :data-page-index="i - 1"
    class="scroll-page"
    :class="{ 'scroll-page--zoomed': zoomMode }"
    :style="zoomMode ? { transform: `scale(${zoomLevel})`, transformOrigin: zoomOrigin } : {}"
  >
    <img ... />
  </div>
</template>
```

### Bug 2: Shift+滚轮替代 Ctrl+滚轮

```typescript
// useZoomPan.ts
function handleWheel(e: WheelEvent) {
  if (!e.shiftKey) return          // 只响应 Shift
  if (zoomMode === 'transform') {
    if (!opts?.zoomTarget?.value) return
    // ... transform-origin
  }
  zoomLevel.value = calcZoomLevel(zoomLevel.value, e.deltaY)
  e.preventDefault()
}
```

### Bug 3: 页面位置缓存

```typescript
// 普通变量，非 ref — 不参与模板渲染
let pagePositions: { top: number; height: number; index: number }[] = []
let positionsDirty = true

function updatePagePositions() {
  if (!scrollContainer.value) return
  const pages = scrollContainer.value.querySelectorAll('[data-page-index]')
  pagePositions = Array.from(pages).map(el => ({
    index: parseInt(el.getAttribute('data-page-index') || '0', 10),
    top: (el as HTMLElement).offsetTop,
    height: (el as HTMLElement).offsetHeight,
  }))
  positionsDirty = false
}

function onScrollThrottled() {
  if (positionsDirty) updatePagePositions()
  // ... 用 pagePositions 替代 querySelectorAll + offsetTop
}
```

**动态页面高度更新：** 图片加载完成后高度变化。在 `setImgRef` 的 `load` 回调中标记 `positionsDirty = true`，下个 scroll 帧会重新计算。

```typescript
function setImgRef(el: HTMLImageElement | null, index: number) {
  if (el) {
    imgRefs.value[index] = el
    if (!el.hasAttribute('data-ratio-set')) {
      el.addEventListener('load', () => {
        el.style.aspectRatio = `${el.naturalWidth} / ${el.naturalHeight}`
        positionsDirty = true   // 图片加载完 → 位置可能变了
      }, { once: true })
      el.setAttribute('data-ratio-set', '')
    }
  }
}
```

### Bug 4: 双页模式统一缩放层

在 `DoubleLayout.vue` 中，图片和外层容器之间加 `double-zoom-layer`：

```vue
<div ref="spreadRef" class="double-wrapper" :style="{ paddingTop: '52px', ... }">
  <div class="double-zoom-layer" :style="zoomStyle">
    <div v-for="pageIdx in currentSpread" :key="pageIdx" class="double-page">
      <img :src="pageUrl(pageIdx)" class="double-image" ... />
    </div>
  </div>
</div>
```

**双页模式 pan 边界修正：** `imageWidth` 改为两张图片宽度之和，以确保拖拽边界正确。

```typescript
// useZoomPan.ts updateViewportMetrics
// 对于双列布局，取所有 img 的宽度之和
const imgs = target.querySelectorAll('img')
let totalWidth = 0
let totalHeight = 0
imgs.forEach(img => {
  const ir = img.getBoundingClientRect()
  totalWidth += ir.width
  totalHeight = Math.max(totalHeight, ir.height)
})
imageWidth = totalWidth / zoomLevel.value
imageHeight = totalHeight / zoomLevel.value
```

### Bug 5: 键盘操作

```typescript
// ViewerContent.vue
function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault(); prevPage()
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault(); nextPage()
  } else if (e.key === 'Escape') {
    e.preventDefault(); closeViewer()
  }
}
onMounted(() => document.addEventListener('keydown', onKeyDown))
onUnmounted(() => document.removeEventListener('keydown', onKeyDown))
```

### Bug 6: page-counter 位置

```css
/* ReaderPage.vue */
.reader-content {
  position: relative;
}

/* ComicPage.vue */
.page-counter {
  position: absolute;
  bottom: 12px;
  right: 12px;
  z-index: 1;
}
```

### Bug 7 + Bug 12: 翻页箭头（含首尾禁用态）

在 `SingleLayout.vue` 和 `DoubleLayout.vue` 中：

```vue
<button
  v-if="!isFirstPage"
  class="nav-arrow nav-arrow--prev"
  @click.stop="emit('prevPage')"
>◀</button>
<button
  v-if="!isLastPage"
  class="nav-arrow nav-arrow--next"
  @click.stop="emit('nextPage')"
>▶</button>
```

```css
.nav-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 48px; height: 48px;
  background: rgba(0,0,0,0.15);
  border: none;
  color: rgba(255,255,255,0.6);
  font-size: 1.5rem;
  cursor: pointer;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s, color 0.15s;
}
.nav-arrow:hover {
  background: rgba(0,0,0,0.4);
  color: #fff;
}
.nav-arrow--prev { left: 8px; }
.nav-arrow--next { right: 8px; }
```

`isFirstPage/computed(() => props.currentPage <= 0)` 用 `v-if` 控制箭头不渲染。

### Bug 14: 触控板双指缩放

`ScrollLayout` 绑定 touch 事件：

```vue
<div ref="scrollContainer"
  @wheel="handleWheel"
  @dblclick="handleDblClick"
  @touchstart="handleTouchStart"
  @touchmove="handleTouchMove"
  @touchend="handleTouchEnd"
>
```

从 `useZoomPan` 解构出 touch 句柄（与 transform 模式共享）。

---

## 3. 键盘快捷键规范

| 键 | 作用 | 单页/双页查看器 | 长条滚动（多页） | 长条滚动（单页模式） |
|----|------|----------------|-----------------|-------------------|
| ← / ↑ | 上一页 | ✅ | ✅ | ✅ |
| → / ↓ | 下一页 | ✅ | ✅ | ✅ |
| Esc | 关闭 | ✅ | ✅ | ✅ |
| 滚轮 | - | **缩放**（无滚动条） | **滚动**翻页 | **翻页**（scroll-snap） |
| Shift + 滚轮 | 缩放 | 缩放 | 缩放 | 缩放 |

---

## 4. 单页滚动模式

### 用户视角的体验

打开一本漫画，竖屏全屏。当前页填满大部分屏幕（减去顶部工具栏）。

- 上一页的**底部约 80px** 露在当前页上方——看到"哦上面还有内容"
- 下一页的**顶部约 80px** 露在当前页下方——看到"下面还有"
- 向下轻轻滚动，下一页平滑滑入，占满屏幕
- 原本的当前页变成"上一页"的上方露出状态
- 操作手感像 PhotoSwipe 单页翻页，但方向是垂直的

不管怎么滚动，始终只有"当前页完整 + 上下相邻页各露 80px"。

### 布局方案

每个 `.scroll-page` 高度固定为 `calc(100vh - 52px)`（减工具栏）。相邻页通过负外边距互相重叠 80px 来实现露出效果。

```css
.scroll-page--single {
  height: calc(100vh - 52px);
  margin-bottom: -80px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.scroll-page--single:last-child {
  margin-bottom: 0;
}
```

### 页面对齐

使用 `scroll-snap-type: y proximity`（不是 mandatory）：

```css
.scroll-container--single {
  scroll-snap-type: y proximity;
}
.scroll-page--single {
  scroll-snap-align: start;
}
```

`proximity` 只在滚动停止位置**接近**页面边界时吸附。缩放后页面高度大于一屏 → 滚动停止位置远离边界 → 不会吸附 → 用户可以自由滚动查看细节。缩放到 1× 后自然恢复吸附能力。

### 切换状态重置

```typescript
watch(() => props.displayMode, () => {
  resetZoom()
  if (scrollContainer.value) scrollContainer.value.scrollTop = 0
})
```

### 性能

单页模式 DOM 始终不多于 3 页（current ± 1）。图片内存窗口保持 `KEEP_RANGE=15` 但实际不会触发（滚动范围有限）。`content-visibility: auto` 保持。`pagePositions` 缓存避免 layout thrashing。

---

## 5. 设置项变更

### useSettings.ts

```typescript
export type Settings = {
  viewerMode: ViewerMode
  viewerOpenAs: ViewerOpenAs
  preloadPages: number
  scrollGap: number
  scrollDisplayMode: 'single' | 'multi'   // NEW
}
const defaults: Settings = {
  viewerMode: 'single',
  viewerOpenAs: 'popup',
  preloadPages: 2,
  scrollGap: 16,
  scrollDisplayMode: 'multi',             // 默认多页
}
```

### SettingsPanel.vue

在"滚动"设置组新增"显示模式"选项按钮组（单页/多页）。

---

## 6. 文件修改清单

| File | Change |
|------|--------|
| `useZoomPan.ts` | Bug 1+9: width 模式改为 transform; Bug 2: Shift 替代 Ctrl |
| `ScrollLayout.vue` | Bug 3: pagePositions 缓存 + 动态更新; Bug 8-14: 单页模式 + scroll-snap + 缩放锚定 + 状态重置 + touch |
| `DoubleLayout.vue` | Bug 4: zoom-layer 外层容器; Bug 7+12: 箭头按钮 |
| `SingleLayout.vue` | Bug 7+12: 箭头按钮 |
| `ViewerContent.vue` | Bug 5: 键盘事件绑定; 传递 scrollDisplayMode |
| `ComicPage.vue` | Bug 6: page-counter absolute 定位 |
| `ReaderPage.vue` | Bug 6: `.reader-content` 加 `position: relative` |
| `useSettings.ts` | Bug 8: `scrollDisplayMode` 设置 |
| `SettingsPanel.vue` | Bug 8: 显示模式选项 UI |

---

## 7. 验证

```bash
cd client && bun test
```

### 手动检查

- [ ] "缩放中"模式滚轮缩放按 Shift 触发，光标位置锚定
- [ ] Ctrl+滚轮不再被拦截
- [ ] 长条滚动快速翻页不卡顿
- [ ] 双页缩放两张图一起放大缩小，拖拽有边界限制
- [ ] ←↑↓→ Esc 键盘均有效
- [ ] page-counter 在 reader-content 右下角内部
- [ ] Single/Double 有 ← → 半透明箭头，首尾页隐藏
- [ ] 单页模式高度正确（减工具栏），scroll-snap proximity 吸附
- [ ] 缩放后（单页模式）可自由滚动，不被 snap 强制吸附
- [ ] 单页/多页切换重置 scrollTop
- [ ] 触控板双指缩放有效
- [ ] 设置中"长条滚动显示模式"可选单页/多页
