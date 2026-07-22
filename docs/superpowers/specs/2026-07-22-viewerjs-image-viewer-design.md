# ImageConfusion 大图查看器设计 (viewerjs)

Date: 2026-07-22

基于 viewerjs 实现 WeChat‑style 图片查看器：点击 ReaderPage 图片 → 浮层打开大图，支持缩放/拖拽/旋转/键盘/触屏/页面导航/预加载。

---

## 1. 背景与问题

当前 ReaderPage 单页滚动模式已支持：
- `scroll‑snap` 一页一页预卷
- 缩略图导航 + 点击跳转
- 键盘 ← → ↑ ↓ PageUp PageDown Home End

但缺少放大查看细节的能力。对于画面复杂或文字较小的漫画页，用户需要点击后全尺寸查看（类似微信聊天图片点击放大的体验）。

## 2. 核心决策

| 维度 | 选择 | 理由 |
|------|------|------|
| 查看库 | **viewerjs** (25KB, zero deps) | 内置缩放/拖拽/旋转/键盘/触屏/画廊模式，API 简洁 |
| 安装方式 | bun `viewerjs` | Tree‑shakeable，Vite 自动处理 CSS |
| 触发方式 | 点击 ReaderPage 图片 → `viewer.show()` | 微信式点击打开，Esc 或点击外部关闭 |
| 页导航 | 翻页按钮 + 键盘 ← → | viewerjs gallery 模式原生支持 |
| 预加载 | ±2 页（包括当前） | 前后各 2 页共 5 页预取，跟随 viewer 当前索引 |
| 工具栏 | zoom in/out, reset, rotate±90°, download, fullscreen | viewerjs 原生 + 自定义 download |
| URL hash | 不更改 | viewer 是当前路由内的叠加层，切换页面不改变 hash |
| 关闭行为 | 回到当前漫画页的当前位置 | viewer 关闭后 scroll 位置不变 |

## 3. viewerjs 集成策略

viewerjs 支持画廊模式（`gallery: true`），传入多个图片 URL 时提供上下页切换。

```ts
import Viewer from 'viewerjs'
import 'viewerjs/dist/viewer.css'

const viewer = new Viewer(element, {
  url: 'src',
  navbar: false,
  title: false,
  toolbar: {
    zoomIn: 4,
    zoomOut: 4,
    oneToOne: 4,
    reset: 4,
    rotateLeft: 4,
    rotateRight: 4,
    download: () => downloadCurrent(),
  },
  // gallery mode
  viewed(event) {
    // event.detail.initialImageIndex — 当前页索引
    preloadAdjacent(index)
  },
})
```

### 3.1 为什么不直接 new Viewer(imageElement)

ReaderPage 中的图片使用 `<img :src="pageSrc">` 动态加载，直接 new Viewer 会导致 viewer 在组件销毁时残留。

方案：**动态构建图片列表 + 用 div 容器初始化**

1. 在 ReaderPage 维护 `imageUrls: Ref<string[]>`（所有解密页 URL）
2. 点击当前图片时，创建一个隐藏的 `<div>` 容器，内含多个 `<img>`（或使用 `url` 属性传图片列表）
3. `new Viewer(container, { url: 'src' })` 并跳转到当前索引
4. viewer 内部 `<img>` 的 `src` 指向 `imageUrls[i]`
5. 组件 unmount 时 `viewer.destroy()`

### 3.2 预加载

viewerjs 不内置预加载。使用原生 `<img>` 的 `loading="lazy"` 属性 + 手动在 `viewed` 事件中创建隐藏 `<link rel="preload">` 或提前设置后续图片 src。

简化方案：**直接用 `imageUrls` 全部传入**。由于 reader 本身已有 preload 逻辑，viewer 接管后其内部的 img 元素由浏览器按需加载。如果担心视图外图片加载，加 `loading="lazy"`。

## 4. 组件树

```
ReaderPage.vue
├── ComicPage.vue (×N, 通过 v-for)
│   └── <img @click="openViewer(index)">   ← 新增 @click
├── <ImageViewer>
│   ├── viewerjs 容器的包装
│   └── 生命周期管理
```

### 4.1 `ImageViewer.vue` (新)

**Props:**

| 属性 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `images` | `string[]` | 是 | 所有页面图片 URL |
| `initialIndex` | `number` | 是 | 初始显示页索引 |
| `visible` | `boolean` | 是 | 控制查看器显示/隐藏 |
| `comicName` | `string` | 否 | 漫画名称（用于下载文件名） |

**Events:**

| 事件 | 参数 | 说明 |
|------|------|------|
| `close` | — | 用户关闭查看器 |
| `pageChange` | `index: number` | 查看器内部页切换 |

**行为:**
- `visible=true` → 创建 viewerjs 实例并 `show()`
- `visible=false` → `destroy()` 或 `hide()` 并清空引用
- Props 变化时（`images` 或 `initialIndex`）→ 重建 viewer 实例

### 4.2 `ReaderPage.vue` 变更

```vue
<script setup lang="ts">
const showViewer = ref(false)
const viewerIndex = ref(0)

function openViewer(index: number) {
  viewerIndex.value = index
  // 收集已加载的所有页面 URL
  showViewer.value = true
}

function closeViewer() {
  showViewer.value = false
}
</script>

<template>
  <ComicPage
    v-for="(page, index) in pages"
    @click="openViewer(index)"
  />
  <ImageViewer
    :images="pageUrls"
    :initial-index="viewerIndex"
    :visible="showViewer"
    @close="closeViewer"
  />
</template>
```

### 4.3 `ComicPage.vue` 变更

在图片容器上添加 `@click` emit：

```vue
<script setup lang="ts">
const emit = defineEmits<{ click: [void] }>()
</script>

<template>
  <div class="page" @click="emit('click')">
    <img :src="src" loading="lazy" />
  </div>
</template>
```

## 5. 样式设计

遵循 neo‑brutalist 主题：

- viewerjs 默认深色背景（`background-color: rgba(0, 0, 0, 0.9)`）
- 覆盖 toolbarbutton 样式：直角、CSS 变量颜色、hover 用项目 `--color-accent`

```css
/* ImageViewer.vue */
:deep(.viewer-backdrop) {
  background-color: rgba(0, 0, 0, 0.92) !important;
}
:deep(.viewer-button) {
  background: var(--color-bg);
  color: var(--color-text);
  border-radius: 0 !important;       /* 直角 */
  box-shadow: 4px 4px 0 0 var(--color-shadow);
}
:deep(.viewer-button:hover) {
  background: var(--color-accent);
  color: var(--color-bg);
}
/* 右上关闭按钮藏到更醒目位置，放 toolbar 里 */
:deep(.viewer-close) {
  display: none;
}
```

## 6. 工具栏定义

viewerjs `toolbar` option 接受对象：

```ts
toolbar: {
  zoomIn: { show: 3, size: 'large' },
  zoomOut: { show: 4, size: 'large' },
  reset: { show: 4, size: 'large' },
  rotateLeft: { show: 4, size: 'large' },
  rotateRight: { show: 4, size: 'large' },
  prev: { show: 4, size: 'large' },
  next: { show: 4, size: 'large' },
  download: { show: 3, size: 'large' },
  fullscreen: { show: 4, size: 'large' },
}
```

顺序（从左到右）：

```
prev | next | zoomOut | zoomIn | reset | rotateLeft | rotateRight | download | fullscreen
```

### download 实现

viewerjs 不支持内置 download。在 toolbar 配置中自定义：

```ts
toolbar: {
  download() {
    const a = document.createElement('a')
    a.href = currentImageUrl  // 当前页 URL
    a.download = `${comicName}_${currentIndex + 1}.jpg`
    a.click()
  }
}
```

## 7. 键盘与鼠标导航

### 7.1 键盘

viewerjs 内置键盘支持（`keyboard: true`，默认开启）：

| 按键 | 行为 |
|------|------|
| `Esc` | 关闭查看器 |
| `←` | 上一页 |
| `→` | 下一页 |
| `+` / `=` | 放大 |
| `-` | 缩小 |
| `0` | 重置缩放 |
| `Ctrl+0` | 重置 |

### 7.2 鼠标滚轮

viewerjs 默认鼠标滚轮 = 缩放。改为更自然的交互：

| 操作 | 行为 |
|------|------|
| 滚轮（无修饰键） | 上下翻页（上一张/下一张） |
| `Ctrl` + 滚轮 | 放大 / 缩小 |

**实现方式：**

```ts
// 初始化时禁用 viewerjs 内置滚轮
const viewer = new Viewer(container, {
  wheel: false,   // 禁止 viewerjs 默认滚轮缩放
  // ...
})

// 在挂载后绑定自定义滚轮事件
container.addEventListener('wheel', (e: WheelEvent) => {
  e.preventDefault()
  if (e.ctrlKey) {
    // Ctrl + 滚轮 → 缩放
    const ratio = e.deltaY < 0 ? 0.1 : -0.1
    viewer.zoom(ratio, { x: e.clientX, y: e.clientY })
  } else {
    // 滚轮 → 翻页
    if (e.deltaY < 0) viewer.prev()
    else viewer.next()
  }
}, { passive: false })
```

> **注意：** 由于 `wheel: false` 禁用后 viewerjs 不再处理任何滚轮事件，上述自定义 handler 确保所有滚轮操作都有明确行为，不存在透传导致父容器滚动。

### 7.3 冲突处理

ReaderPage 自身的键盘导航在 viewer 打开时不应生效。在 ReaderPage 中，当 `showViewer.value === true` 时跳过键盘 handler 即可。

## 8. 预加载策略

viewerjs gallery 模式下，内部 `<img>` 的 `src` 直接指向 `pageUrls[i]`。浏览器会按需加载当前和邻近图片。

额外优化：在 `viewed` 事件中，手动创建 `<link rel="preload">` 标签预取 ±2 页：

```ts
const preloadLinks: HTMLLinkElement[] = []

function preloadAdjacent(index: number, urls: string[]) {
  // 清除旧 preload links
  preloadLinks.forEach(link => link.remove())
  preloadLinks.length = 0

  for (let i = Math.max(0, index - 2); i <= Math.min(urls.length - 1, index + 2); i++) {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = urls[i]
    document.head.appendChild(link)
    preloadLinks.push(link)
  }
}
```

## 9. 生命周期管理

| 时机 | 操作 |
|------|------|
| `ImageViewer` mounted | 只做初始化准备，不创建 viewer |
| `visible` → `true` | 创建容器 div，构建 `<img>` 列表，`new Viewer()`，`viewer.show()` |
| `visible` → `false` | `viewer.destroy()`，清空所有引用 |
| `images` 变化 | `destroy()` → 重建 |
| `initialIndex` 变化 | `viewer.index = newIndex`（不重建，只跳转） |
| 组件 `onUnmounted` | 确保 `destroy()` |

## 10. 边界情况

| 场景 | 行为 |
|------|------|
| 只有 1 页 | 隐藏 prev/next 按钮（viewerjs 自动做） |
| 当前页图片加载失败（404） | 显示加载失败占位，不弹 viewer；查看器内显示 broken image |
| 切换页面时 URL 还未加载完成 | viewerjs 等待 img onload |
| 快速关闭/打开 | destroy → init 间隔，用 `nextTick` 确保 DOM 已清理 |
| 触屏设备 | viewerjs 原生支持触屏拖拽/双指缩放 |
| Viewer 打开时路由离开 | 在 `onBeforeRouteLeave` 中 `destroy()` |

## 11. 文件变更清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `src/client/components/reader/ImageViewer.vue` | **新增** | viewerjs 包装组件 |
| `src/client/components/reader/ComicPage.vue` | 修改 | 添加 `@click` emit |
| `src/client/pages/ReaderPage.vue` | 修改 | 集成 ImageViewer，showViewer/viewerIndex 状态，跳过键盘 handler |
| `package.json` | 修改 | 添加 `viewerjs` 依赖 |
| `docs/superpowers/specs/2026-07-22-viewerjs-image-viewer-design.md` | 新增 | 本设计文档 |

## 12. 测试计划

| 测试 | 类型 | 内容 |
|------|------|------|
| 点击图片打开 viewer | 组件测试 | ComicPage click emit → ReaderPage showViewer = true |
| viewer 显示当前页 | 组件测试 | ImageViewer 以 initialIndex=2 打开，确认 viewer 内图片 src 正确 |
| viewer 翻页 | 组件测试 | 模拟 ← → 键或点击 prev/next |
| viewer 关闭 | 组件测试 | Esc 或调用 close → showViewer = false |
| viewer 工具栏 | 组件测试 | 确认 zoomIn/Out/reset/rotate 按钮存在且可点击 |
| 键盘冲突 | 组件测试 | viewer 打开时 ReaderPage 键盘 handler 跳过 |
| 生命周期 | 集成测试 | 反复打开/关闭 viewer，无内存泄漏 |
| 预加载 | 集成测试 | viewer 打开后 ±2 页 preload link 被添加到 head |
| 路由离开清理 | 集成测试 | viewer 打开时离开路由 → viewer destroy |
| 边界：1 页 | 组件测试 | 单页时 prev/next 隐藏 |
| 边界：图片 404 | 组件测试 | 图片加载失败时 viewer 显示 broken image 占位 |

## 13. 兼容性

- 不影响现有 ReaderPage 滚动、键盘导航、缩略图导航
- 不影响 ComicDetailPage、GalleryPage、ConfusePage
- 不影响 URL hash 和路由
- viewer 关闭后 scroll 位置保持，阅读进度不丢失

## 14. 第一性原理检查

- **像素 + 空间填充曲线 → 重排列 → 图片**：查看器只展示 decrypt 后的图片，不改变像素
- **所有处理在服务端完成**：查看器全部是前端行为，不涉及服务端
