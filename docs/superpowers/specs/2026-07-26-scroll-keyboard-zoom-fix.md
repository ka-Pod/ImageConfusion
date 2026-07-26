# ScrollLayout 键盘 + 缩放修复

Date: 2026-07-26

## 问题

| # | 问题 | 根因 | 修法 |
|---|------|------|------|
| 1 | 单页模式滚动卡顿 | 图片加载触发回流 + scroll-snap 重计算 | 加 `aspect-ratio` 预占位 + Performance 验证 |
| 2 | 键盘按一次指标变、两次才翻页 | `programmaticScrollGuard` 挡了第二次 | 删 guard |
| 3 | 放大后键盘跳到下一页 | 键盘始终触发 scrollToPage | 放大 >1.5x 时改为微移 |

---

## 修法

### 1. 删 programmaticScrollGuard

当前 watch：

```typescript
watch(() => props.currentPage, (newPage) => {
  if (fromScroll || programmaticScrollGuard) {
    fromScroll = false
    programmaticScrollGuard = false
    return
  }
  scrollToPage(newPage)
  reconcileImages(newPage)
})
```

改为：

```typescript
watch(() => props.currentPage, (newPage) => {
  if (fromScroll) {
    fromScroll = false
    return
  }
  scrollToPage(newPage)
  reconcileImages(newPage)
})
```

`scrollToPage` 中不再设 `programmaticScrollGuard`，只保留 `programmaticScrollTarget`：

```typescript
function scrollToPage(index: number) {
  if (!scrollContainer.value) return
  if (positionsDirty) updatePagePositions()
  const safeIndex = Math.max(0, Math.min(index, props.totalPages - 1))
  const pos = pagePositions.find(p => p.index === safeIndex)
  if (pos) {
    programmaticScrollTarget = safeIndex
    scrollContainer.value.scrollTo({ top: pos.top, behavior: 'smooth' })
  }
}
```

删掉模块变量 `programmaticScrollGuard`（只剩 `programmaticScrollTarget`）。

**验证：** 连按 ← → 每次都能动，不会隔一次才动。

### 2. ScrollLayout 内部键盘监听 + 放大微移

在 ScrollLayout 的 `onMounted` 中加键盘监听：

```typescript
onMounted(async () => {
  await nextTick()
  setupObserver()
  setupMutationObserver()
  reconcileImages(0)
  updatePagePositions()
  updateSnapBehavior()
  if (props.currentPage > 0) {
    scrollToPage(props.currentPage)
  }
  if (scrollContainer.value) {
    resizeObserver = new ResizeObserver(() => updateSnapBehavior())
    resizeObserver.observe(scrollContainer.value)
  }

  // 内部键盘监听：用 capture 阶段优先拦截，放大模式下替代 ViewerContent 的翻页
  document.addEventListener('keydown', onInternalKeyDown, { capture: true })
})

onUnmounted(() => {
  // ... 原有清理
  document.removeEventListener('keydown', onInternalKeyDown, { capture: true })
})

function onInternalKeyDown(e: KeyboardEvent) {
  if (zoomLevel <= 1.5 || !scrollContainer.value) return
  const key = e.key
  const isUpDown = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
  if (!isUpDown) return
  e.preventDefault()
  e.stopImmediatePropagation() // capture 阶段拦截，ViewerContent 收不到
  const step = scrollContainer.value.clientHeight * 0.3
  const delta = (key === 'ArrowDown' || key === 'ArrowRight') ? step : -step
  scrollContainer.value.scrollBy({ top: delta, behavior: 'smooth' })
}
```

**关键：** `{ capture: true }` 让 ScrollLayout 在 capture 阶段先拿到键盘事件。放大时 `stopImmediatePropagation` 阻止事件到 ViewerContent。不放大时 return，事件正常传递。

### 3. 滚动卡顿（先查再修）

开 Chrome DevTools > Performance > 勾选 "Web Vitals" > 录制翻页操作。关注：

- **Layout shifts**（紫色条）—— 图片加载导致的回流
- **Long tasks**（红色条顶）—— 主线程卡死
- **Frames**（绿色条）—— 掉帧就是卡

最可能的原因：`scroll-snap-type: y proximity` 在图片加载前后高度变化导致 snap 重新计算。如果在Performance上看到紫色Layout条伴随每次图片加载，加 `aspect-ratio` 在.card 上让浏览器提前预留空间。

---

## 文件

| 文件 | 改什么 |
|------|--------|
| `client/components/viewer/layouts/ScrollLayout.vue` | 删 `programmaticScrollGuard`；加 `onInternalKeyDown`；onMounted/onUnmounted 注册清理 |

## 验证

```bash
bun test                     # 服务端无回归
cd client && bunx vitest run # 前端组件测试通过
```

手动：

1. 连按 ← →，每次都能翻页
2. 放大到 >1.5x，按上下键 → 微移不翻页
3. 缩回 1x，按上下键 → 正常翻页
