# PhotoSwipe 弹出窗口大图查看器设计

Date: 2026-07-22

基于 PhotoSwipe v5 实现独立窗口大图查看器：ReaderPage 点击图片 → `window.open` 弹出新窗口 → PhotoSwipe 渲染全尺寸图片。顶部固定工具栏，完全自定义 UI，匹配 neo‑brutalist 项目风格。

---

## 1. 背景

上一版使用 viewerjs 实现内联覆盖层（ImageViewer.vue），存在两个问题：

1. **viewerjs 的 toolbar 可定制性差**，无法覆盖其按钮样式，与项目 neo‑brutalist 风格冲突
2. **覆盖层模式**在 ReaderPage 内引入了额外的状态管理（showViewer、viewerIndex、pageUrls、keyboard guard）

改用 PhotoSwipe v5 + 弹出窗口方案解决这两个问题：
- PhotoSwipe 是 headless 的，UI 完全自定义
- 弹出窗口是独立窗口，与 ReaderPage 完全解耦，不需要任何状态同步

## 2. 核心决策

| 维度 | 选择 | 理由 |
|------|------|------|
| 查看库 | **PhotoSwipe v5** | headless 架构，UI 完全自定义，内置缩放/拖拽/触摸/翻页 |
| 窗口模式 | `window.open()` 弹出窗口 | 与主窗口完全解耦，关闭不影响阅读进度 |
| 窗口命名 | `'image-viewer-popup'` | 同名窗口复用，多次点击不堆叠 |
| 工具栏 | 纯自定义 HTML/CSS | 完全匹配 neo‑brutalist 主题 |
| 图片源 | `/api/gallery/${comicId}/page/${i}` | 与 ReaderPage 同一个 API，即时解密 |
| URL 参数 | `?page=N&total=M` | 弹出窗口从 URL 获取初始状态，不依赖 parent |

## 3. 用户操作流程

```
ReaderPage                    弹出窗口
┌──────────────┐              ┌──────────────────────┐
│ 翻到第 3 页   │              │                      │
│ [点击图片] ───┼─window.open─→│  ViewerPopupPage.vue │
│              │              │  ┌─顶部工具栏────┐   │
│ 翻到第 5 页   │              │  │ [×] 3/12 [◀][▶]│   │
│ [再次点击] ───┼─复用同一窗口─→│  └──────────────┘   │
│              │ 跳转到第 5 页 │  ┌─PSWP────────┐   │
│              │              │  │  图片       │   │
│              │              │  └────────────┘   │
│ [Esc 关闭]   │              │  [窗口关闭]        │
└──────────────┘              └──────────────────────┘
```

## 4. 组件与路由

### 4.1 新路由 `/viewer/:comicId`

`src/client/router/index.ts` 新增：

```ts
{
  path: '/viewer/:comicId',
  name: 'viewer',
  component: () => import('../pages/ViewerPopupPage.vue'),
}
```

ViewerPopupPage 不是 ReaderPage 的子组件，是完全独立的路由页面。

### 4.2 ViewerPopupPage.vue（新）

**URL 参数：**
- `:comicId` — 路由参数，漫画 ID
- `?page=N` — 初始页码（0-based）
- `?total=M` — 总页数

**页面结构：**

```vue
<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import PhotoSwipe from 'photoswipe'
import 'photoswipe/dist/photoswipe.css'

const route = useRoute()
const comicId = route.params.comicId as string
const currentIndex = ref(parseInt((route.query.page as string) || '0', 10))
const totalPages = ref(parseInt((route.query.total as string) || '1', 10))

// 构建图片数据源
const items = computed(() =>
  Array.from({ length: totalPages.value }, (_, i) => ({
    src: `/api/gallery/${comicId}/page/${i}`,
    w: 0,   // PhotoSwipe 自动获取宽高
    h: 0,
  }))
)

let pswp: PhotoSwipe | null = null

function openPhotoSwipe() {
  pswp = new PhotoSwipe({
    dataSource: items.value,
    index: currentIndex.value,
    bgOpacity: 1,
    showHideAnimationType: 'fade',
    wheelToZoom: false,      // 我们自己控制滚轮
    pinchToClose: false,      // 双指捏合不关闭
    closeOnVerticalDrag: false,
  })
  
  pswp.on('change', () => {
    currentIndex.value = pswp!.currIndex
  })
  
  pswp.on('close', () => {
    window.close()  // PhotoSwipe 关闭 → 关闭弹出窗口
  })
  
  pswp.init()
}

// 工具栏事件绑定（在 pswp.init 后）
function setupToolbar() {
  // prev / next 绑定到 pswp.prev / pswp.next
  // close 绑定到 pswp.close → window.close
}
</script>

<template>
  <div class="viewer-root">
    <!-- 顶部固定工具栏 -->
    <div class="viewer-toolbar">
      <button class="btn btn-icon" @click="pswp?.close()">×</button>
      <span class="page-indicator">{{ currentIndex + 1 }} / {{ totalPages }}</span>
      <button class="btn btn-icon" @click="pswp?.prev()">◀</button>
      <button class="btn btn-icon" @click="pswp?.next()">▶</button>
    </div>
    <!-- PhotoSwipe 的容器 -->
    <div id="pswp-container" />
  </div>
</template>

<style scoped>
/* 全屏纯黑背景 */
.viewer-root {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 1;
}

/* 顶部工具栏 — 固定，不随图片缩放滚动 */
.viewer-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 24px;
  background: var(--color-bg);
  border-bottom: 2px solid var(--border);
  box-shadow: 0 4px 0 0 var(--color-shadow);
}
</style>
```

### 4.3 ReaderPage.vue 变更

移除旧 ImageViewer 集成代码，改用 `window.open`：

```ts
// 删除：import ImageViewer from '../components/reader/ImageViewer.vue'
// 删除：showViewer, viewerIndex, pageUrls, closeViewer refs
// 删除：<ImageViewer> template

function openViewer(index: number) {
  window.open(
    `/viewer/${comicId}?page=${index}&total=${totalPages.value}`,
    'image-viewer-popup',
    'width=1200,height=800'
  )
}
```

`useKeyboard` 恢复为 `() => true`（不再需要 showViewer guard）：

```ts
useKeyboard(() => true, prevPage, nextPage, () => loadPage(0), () => loadPage(totalPages.value - 1))
```

`@click="openViewer(currentPage)"` 保留在 ComicPage 上（已存在于当前版本）。

### 4.4 image-viewer-utils.ts → viewer-utils.ts

重命名并精简：删除 `preloadAdjacent` 和 `clearPreloadLinks`（PhotoSwipe 内部处理预加载），只保留 `handleWheel`。

```ts
import type PhotoSwipe from 'photoswipe'

export function handleWheel(e: WheelEvent, pswp: PhotoSwipe): void {
  e.preventDefault()
  if (e.ctrlKey) {
    // Ctrl+滚轮：缩放（PhotoSwipe zoomTo 接收绝对缩放值）
    const ratio = e.deltaY < 0 ? 1.1 : 0.9
    pswp.zoomTo(ratio * pswp.currZoomLevel, { x: e.clientX, y: e.clientY })
  } else {
    // 裸滚轮：翻页
    if (e.deltaY < 0) pswp.prev()
    else pswp.next()
  }
}
```

## 5. 工具栏 UI 设计

顶部固定栏，neo‑brutalist 风格：

```
┌─────────────────────────────────────────────────┐
│ [×]           1 / 12           [◀]     [▶]      │
└─────────────────────────────────────────────────┘
```

**样式规则：**
- `background: var(--color-bg)`（项目主色）
- `border-bottom: 2px solid var(--border)`
- `box-shadow: 0 4px 0 0 var(--color-shadow)`（硬阴影）
- 所有按钮 `border-radius: 0`（直角）
- 按钮 hover: `background: var(--color-accent)`，`color: var(--color-bg)`
- 页码文字: `font-size: 1rem`，`font-weight: 700`

## 6. 交互行为

| 操作 | 行为 | 实现方 |
|------|------|--------|
| 点击 `[×]` | 关闭弹出窗口 | `window.close()` |
| 点击 `[◀]` | 上一页 | `pswp.prev()` |
| 点击 `[▶]` | 下一页 | `pswp.next()` |
| 滚轮（无修饰键） | 翻页 | `pswp.prev() / next()` via `handleWheel` |
| `Ctrl` + 滚轮 | 缩放 | `pswp.zoomTo()` via `handleWheel` |
| 拖拽图片 | 平移 | PhotoSwipe 内置 |
| 点击图片左/右边缘 | 翻页 | PhotoSwipe 内置 `clickToCloseNonZoomable: false` + `preload` |
| 双击图片 | 缩放/还原 | PhotoSwipe 内置 |
| 键盘 `← →` | 翻页 | PhotoSwipe 内置 |
| 键盘 `Esc` | 关闭 | PhotoSwipe 内置 → `window.close()` |
| 触屏双指缩放 | 缩放 | PhotoSwipe 内置 |

## 7. 预加载

PhotoSwipe v5 有内置 lazy loading，通过 `preload` 选项控制（默认预加载当前页前后各 1 帧）。设为 `[2, 2]` 以匹配原 ±2 页需求：

```ts
new PhotoSwipe({
  preload: [2, 2],
  ...
})
```

不需要手动创建 `<link rel="preload">`。

## 8. 生命周期

| 时机 | 操作 |
|------|------|
| ViewerPopupPage mounted | `initPhotoSwipe()`，绑定工具栏事件，绑定滚轮事件 |
| 用户翻页 | `change` 事件更新 `currentIndex`，更新 URL（replaceState） |
| 用户按 Esc / 点击 × | `close` 事件 → `window.close()` |
| 窗口关闭 | `onUnmounted` → `pswp.destroy()`（如未自动销毁） |

## 9. 边界情况

| 场景 | 行为 |
|------|------|
| 只有 1 页 | 工具栏隐藏 `[◀] [▶]`（PhotoSwipe 的 prev/next 不可用时，手动隐藏按钮） |
| 图片 404 | PhotoSwipe 显示 broken image（原生 `<img>` 行为） |
| 窗口被浏览器拦截 | 已阻止时 `window.open` 返回 `null`，不报错即可 |
| Visitor 手动刷新弹窗 | ViewerPopupPage 从路由参数重建 PhotoSwipe，正常恢复 |

## 10. 浏览器弹出窗口拦截

`window.open` 必须在用户手势（click）中同步调用，否则浏览器拦截。

ReaderPage 的 `@click="openViewer(currentPage)"` 是用户手势触发，满足条件。

如果被拦截（`window.open` 返回 `null`），可以静默失败或提示用户允许弹窗。

## 11. 文件变更清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `src/client/pages/ViewerPopupPage.vue` | **新增** | PhotoSwipe 弹出窗口页面 |
| `src/client/router/index.ts` | 修改 | 添加 `/viewer/:comicId` 路由 |
| `src/client/pages/ReaderPage.vue` | 修改 | `openViewer` 改为 `window.open`，移除 ImageViewer 集成 |
| `src/client/components/reader/image-viewer-utils.ts` | 修改 | 保留 `handleWheel`，移除 `preloadAdjacent` |
| `src/client/components/reader/ImageViewer.vue` | **删除** | viewerjs 遗物 |
| `src/client/components/reader/ImageViewer.test.ts` | **删除** | viewerjs 测试 |
| `src/client/components/reader/happy-dom-setup.ts` | **重命名** | 改为 `test-dom-setup.ts`，保留供通用 DOM 测试使用 |
| `src/client/pages/ReaderPage.test.ts` | 修改 | 移除 pageUrls/keyboard guard 测试 |
| `package.json` | 修改 | `viewerjs` → `photoswipe` |

## 12. 测试计划

| 测试 | 类型 | 内容 |
|------|------|------|
| `handleWheel` | 单元测试 | 裸滚轮 = 翻页，Ctrl+滚轮 = 缩放（复用已有测试，无 DOM 依赖） |
| viewer URL 构建 | 单元测试 | `openViewer` 生成正确的 URL（`/viewer/${comicId}?page=${n}&total=${m}`） |
| 路由存在 | 集成测试 | `/viewer/:comicId` 可正确加载 ViewerPopupPage |
| 工具栏渲染 | 手动/视觉 | 检查按钮样式、页码显示、顶部固定 |

## 13. 第一性原理检查

- **像素 + 空间填充曲线 → 重排列 → 图片**：查看器只展示 decrypt 后的图片，不改变像素
- **encrypt 产出 ZIP，decrypt 消费 ZIP**：图片来自 Gallery 的即时解密 API，消费方式不变
- **所有处理在服务端完成**：查看器全部是前端行为，不涉及服务端
- **弹出窗口隔离**：ReaderPage 和 ViewerPopupPage 完全独立，没有共享状态
