# Viewer Bugfix 3 — 长条滚动 & 键盘快捷键 & 双页间距

Date: 2026-07-26

**Goal:** 修复长条滚动模式（ScrollLayout）15 个 bug、useZoomPan（平移拖拽）和 DoubleLayout（双页间距）共 17 个问题，建立 viewer 组件测试覆盖。

---

## 1. Bug 清单

| # | 组件 | 级别 | 问题 | 影响 |
|---|------|------|------|------|
| 1 | ScrollLayout | 🔴 Critical | IntersectionObserver 发射 `update:currentPage` 未设 `fromScroll` → watch 触发 `scrollToPage()` 对抗用户滚动 | 滚动卡顿、弹跳，从列表页点击后跳到后页 |
| 2 | ScrollLayout | 🟠 High | `onMounted` 未调用 `scrollToPage(props.currentPage)`，初始页位置靠图片加载后漂移修正 | 非首页打开时位置错误 |
| 3 | ScrollLayout | 🟠 High | `toolbarVisible` 无条件发射，注释说"单页模式"但代码未检查 `scrollDisplayMode` | 多页模式工具栏闪烁 |
| 4 | ScrollLayout | 🟡 Med | `pagePositions` 在图片加载前计算，基于占位尺寸而非实际图片尺寸 | 首次导航位置偏移，加载后跳变 |
| 5 | ScrollLayout | 🟡 Med | scroll-end timer 硬编码 `1500` 做页高估算，对变高页面完全错误 | 滚动停止后 reconcile 图片批次错误 |
| 6 | ScrollLayout | 🟡 Med | Shift+zoom margin 补偿硬编码 `8`，多页模式实际 gap 是 `props.scrollGap`（默认 16px） | 缩放后卡片间距错位 |
| 7 | ScrollLayout | 🟡 Med | 未加载图片 `offsetHeight=0`，缩放补偿公式用 0 高度 | 缩放后远处卡片间距异常 |
| 8 | ScrollLayout | 🟡 Med | 图片无 `error` 事件处理，只绑了 `load` | 404 图片永久损坏状态、positionDirty 未设 |
| 9 | ScrollLayout | 🔵 Low | `scrollToPage` 无边界检查，负/越界索引静默 | 仅调试困难 |
| 10 | ScrollLayout | 🔵 Low | 缩放状态持续保持（mahIndex 设计如此），但多次缩放+滚动后与 #7 复合加剧间距恶化 | 边缘场景 |
| 11 | ScrollLayout | 🔵 Low | `img.src=''` 再 `removeAttribute('src')` 可能触发多余请求 | 极小性能浪费 |
| 12 | useZoomPan | 🟠 High | `panOffset` 被返回但 `zoomStyle` 不含 `translate`，拖动后平移无效果 | SingleLayout/DoubleLayout 放大后不能拖拽 |
| 13 | DoubleLayout | 🟢 Low | `.double-wrapper` / `.double-zoom-layer` 各 `gap:4px` + `flex:1` + 竖图 `object-fit:contain` 造成视觉间隙过大 | 用户要求 gap:0 |
| 14 | ViewerContent | ✅ **已修** | `onKeyDown` 被 `onMounted` 引用但函数从未定义 → ReferenceError 崩溃 | 应用启动即崩 |
| 15 | ScrollLayout | 🔴 Critical | **平滑滚动中间事件循环**：键盘→`scrollToPage({smooth})`→中间scroll→`fromScroll`逐次消费→末尾重新触发`scrollToPage`（见 §2.15） | 工具栏页数闪烁、滚动抖动 |
| 16 | SingleLayout / DoubleLayout | 🟡 Med | **放大状态拖拽误触翻页**：`zoomLevel>1`时`handleMouseDown`设`isDragging`，但`click`仍无条件触发`prevPage/nextPage` | 用户想拖拽平移时被翻页打断 |

> Bug 14 已在本次会话中修复，不再列入计划。

---

## 2. 修复方案

### 2.1 Bug 1: IntersectionObserver 不要发射 update:currentPage

**根因：** Observer 发射 `update:currentPage` 但无法设 `fromScroll` → watch 的 guard 失效，调用 `scrollToPage()` 对抗用户滚动。

**修复：**
```typescript
// ScrollLayout.vue setupObserver()
observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      const idx = parseInt(entry.target.getAttribute('data-page-index') || '', 10)
      if (!isNaN(idx)) {
        reconcileImages(idx)    // 只做图片管理
        // ❌ 不发射 update:currentPage — 由 onScrollThrottled 负责
      }
    }
  }
}, { rootMargin: '-52px 0px 0px 0px', threshold: 0.1 })
```

**关联修改：** `onScrollThrottled` 中 `emit('update:currentPage', closestIdx)` 保持，IntersectionObserver 删除对应的 emit 行。

### 2.2 Bug 2: onMounted 结束前 scrollToPage(initial)

```typescript
// onMounted 末尾
await nextTick()
// ...
if (props.currentPage > 0) {
  scrollToPage(props.currentPage)
}
```

### 2.3 Bug 3: toolbarVisible 加模式判断

```typescript
// onScrollThrottled 中
if (props.scrollDisplayMode === 'single') {
  if (st > lastScrollTop) emit('toolbarVisible', false)
  else if (st < lastScrollTop) emit('toolbarVisible', true)
}
lastScrollTop = st
```

### 2.4 Bug 4: pagePositions 初始化 + 图片加载后重计算保留

当前机制（`positionsDirty = true` + `load` 回调中设 `positionsDirty = true` + `updatePagePositions()`）在结构上是正确的。修复 F11（onMounted 调用 scrollToPage）时初始位置误差会被图片加载后的首次 scroll 修正。**不需额外修改**，但需要在 onMounted 中确保 `updatePagePositions()` 在 `scrollToPage()` **之前**调用。

```typescript
// onMounted
updatePagePositions()    // 先算位置
if (props.currentPage > 0) {
  scrollToPage(props.currentPage)  // 再导航
}
```

### 2.5 Bug 5: scroll-end timer 改用 pagePositions 查找

```typescript
scrollEndTimer = setTimeout(() => {
  if (!scrollContainer.value) return
  if (positionsDirty) updatePagePositions()
  const scrollCenter = scrollContainer.value.scrollTop + scrollContainer.value.clientHeight / 2
  // 用 pagePositions 找最近页，替代 1500 硬编码
  let closestIdx = 0
  let closestDist = Infinity
  for (const p of pagePositions) {
    const elCenter = p.top + p.height / 2
    const dist = Math.abs(elCenter - scrollCenter)
    if (dist < closestDist) { closestDist = dist; closestIdx = p.index }
  }
  reconcileImages(closestIdx)
}, 300)
```

### 2.6 Bug 6: margin 补偿使用实际 gap

```typescript
// handleWheel Shift+zoom
const baseGap = props.scrollDisplayMode === 'single' ? 8 : props.scrollGap
card.style.marginBottom = (baseGap + img.offsetHeight * (zoomLevel - 1)) + 'px'
```

### 2.7 Bug 7: 未加载图片的缩放补偿只对可见/预加载页操作

```typescript
cards.forEach((card, i) => {
  const img = card.querySelector<HTMLElement>('img')
  if (!img) return
  img.style.transform = `scale(${zoomLevel})`
  img.style.transformOrigin = 'center top'
  img.style.transition = 'transform 0.1s ease'

  if (zoomLevel > 1 && i < cards.length - 1) {
    // 只有图片已加载（有自然高度）才做 margin 补偿
    if (img.naturalHeight > 0) {
      const baseGap = props.scrollDisplayMode === 'single' ? 8 : props.scrollGap
      card.style.marginBottom = (baseGap + img.offsetHeight * (zoomLevel - 1)) + 'px'
    } else {
      card.style.marginBottom = ''  // 未加载暂不补偿
    }
  } else {
    card.style.marginBottom = ''
  }
})
```

### 2.8 Bug 8: 图片 error 事件处理

```typescript
// setImgRef 中
el.addEventListener('error', () => {
  positionsDirty = true
  updateSnapBehavior()
}, { once: true })
```

### 2.9 Bug 9: scrollToPage 边界检查

```typescript
function scrollToPage(index: number) {
  const safeIndex = Math.max(0, Math.min(index, props.totalPages - 1))
  // ... 用 safeIndex
}
```

### 2.10 Bug 10: 缩放持久化 — 保留 mahIndex 设计，无修改

仅确认行为：Shift+zoom 后缩放保持，除非切换显示模式或 reset。

### 2.11 Bug 11: 移除多余的 img.src='' 赋值

```typescript
// reconcileImages 中
if (img.src) {
  img.removeAttribute('src')
}
```

### 2.12 Bug 12: useZoomPan zoomStyle 加入 pan offset

```typescript
// useZoomPan.ts zoomStyle
return {
  transform: `scale(${zoomLevel.value}) translate(${panOffset.value.x}px, ${panOffset.value.y}px)`,
  transformOrigin: `${lastTransformOrigin.value.x}% ${lastTransformOrigin.value.y}%`,
}
```

注意 transform 顺序：先 scale 再 translate，这样才能在被缩放的坐标空间中平移。

### 2.13 Bug 13: DoubleLayout gap→0

```css
.double-wrapper { gap: 0; }
.double-zoom-layer { gap: 0; }
```

### 2.14 Bug 14 ✅ 已修 — ViewerContent 补 onKeyDown

本次会话中已修复，无需额外操作。

### 2.15 Bug 15: 平滑滚动中间事件循环

**根因追踪：**

```
键盘 ↓ (page 5)
→ watch fires: fromScroll=false → scrollToPage(4) 开始平滑滚动
  → scrollContainer.scrollTo({ top: pos.top, behavior: 'smooth' })

平滑滚动经过中间位置（仍在 page 4 附近）
→ onScrollThrottled: fromScroll = true（滚动中） → emit(update:currentPage, 4)
→ 父组件 currentPage = 4
→ watch fires: fromScroll == true → return, fromScroll = false  ← 消费掉了

平滑滚动到达 page 4 anchor
→ onScrollThrottled: fromScroll == false（被上次消费）
  → emit(update:currentPage, 4)
→ 父组件 currentPage = 4
→ watch fires: fromScroll == false → scrollToPage(4)  ← ⚠️ 循环了！
```

**修复：** 引入 `programmaticScrollTarget`，在程序化滚动期间阻止 onScrollThrottled 发射和通知：

```typescript
// ScrollLayout.vue
let programmaticScrollTarget: number | null = null
let programmaticScrollGuard = false

function scrollToPage(index: number) {
  if (!scrollContainer.value) return
  if (positionsDirty) updatePagePositions()
  const safeIndex = Math.max(0, Math.min(index, props.totalPages - 1))
  const pos = pagePositions.find(p => p.index === safeIndex)
  if (pos) {
    programmaticScrollTarget = safeIndex
    programmaticScrollGuard = true
    scrollContainer.value.scrollTo({ top: pos.top, behavior: 'smooth' })
  }
}
```

在 `onScrollThrottled` 中判断：

```typescript
function onScrollThrottled() {
  cancelAnimationFrame(scrollRafId)
  scrollRafId = requestAnimationFrame(() => {
    if (!scrollContainer.value) return

    // 程序化滚动期间，不发射 update:currentPage
    if (programmaticScrollTarget !== null) {
      const target = pagePositions.find(p => p.index === programmaticScrollTarget)
      if (target) {
        const st = scrollContainer.value.scrollTop
        if (Math.abs(st - target.top) > 100) {
          return  // 还在动画中，跳过
        }
        // 到达目标附近→清除标记
        programmaticScrollTarget = null
        programmaticScrollGuard = false
      }
    }

    if (positionsDirty) updatePagePositions()
    const container = scrollContainer.value
    const st = container.scrollTop

    // toolbarVisible（仅单页模式）
    if (props.scrollDisplayMode === 'single') {
      if (st > lastScrollTop) emit('toolbarVisible', false)
      else if (st < lastScrollTop) emit('toolbarVisible', true)
    }
    lastScrollTop = st

    // 计算最近页并发射
    const scrollCenter = st + container.clientHeight / 2
    let closestIdx = 0
    let closestDist = Infinity
    for (const p of pagePositions) {
      const elCenter = p.top + p.height / 2
      const dist = Math.abs(elCenter - scrollCenter)
      if (dist < closestDist) { closestDist = dist; closestIdx = p.index }
    }

    // fromScroll 标记区分滚动 vs 外部触发的 currentPage 更新
    fromScroll = true
    emit('update:currentPage', closestIdx)

    if (Math.abs(closestIdx - lastReconciledCenter) > 1) {
      reconcileImages(closestIdx)
      lastReconciledCenter = closestIdx
    }
  })
}
```

`watch` 同时处理 `programmaticScrollGuard`：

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

### 2.16 Bug 16: 放大状态拖拽误触翻页

**根因：** `onSpreadClick` 不检查 mousedown 到 mouseup 之间的移动距离。放大状态下用户想拖拽平移，2px 的移动也被当做"点击"触发翻页。

**修复方案（同时覆盖 SingleLayout 和 DoubleLayout）：**

```typescript
// 共用变量
let clickStartX = 0
let clickStartY = 0

function handleMouseDown(e: MouseEvent) {
  clickStartX = e.clientX
  clickStartY = e.clientY
  // ... rest (isDragging, dragStart, etc.)
}

function handleClick(e: MouseEvent) {
  const dx = Math.abs(e.clientX - clickStartX)
  const dy = Math.abs(e.clientY - clickStartY)
  if (dx > 5 || dy > 5) return  // 是拖拽不是点击，跳过翻页
  // ... rest (compute half, emit prevPage/nextPage)
}
```

---

## 3. 键盘快捷键（当前实现）

| 键 | 单页/双页查看器 | 长条滚动（多页） | 长条滚动（单页） | 实现位置 |
|----|----------------|-----------------|-----------------|---------|
| ← / ↑ | 上一页 | 上一页 | 上一页 | `ViewerContent.onKeyDown` |
| → / ↓ | 下一页 | 下一页 | 下一页 | `ViewerContent.onKeyDown` |
| Esc | 关闭 | 关闭 | 关闭 | `ViewerContent.onKeyDown` |
| 滚轮 | **缩放**（需 Shift） | 滚动翻页 | scroll-snap 翻页 | 各 layout `@wheel` |
| Shift+滚轮 | 缩放 | 缩放 | 缩放 | `useZoomPan.handleWheel` / `ScrollLayout.handleWheel` |

### 3.1 已知差异（设置 UI 说明中标注）

**单页/双页查看器的滚轮行为：** 当前实现中 `useZoomPan.handleWheel` 要求 Shift+滚轮才触发缩放。spec 曾要求无 Shift 时也缩放，但当前架构中这会导致 SingleLayout / DoubleLayout 无法区分"用户想缩放"和"浏览器默认滚动"，故维持 Shift+滚轮触发。该差异在设置面板 tooltip 中标注。

其他行为已匹配 AGENTS.md 和设计文档中的规范，无需修改。

---

## 4. 测试计划

### 4.1 新增测试文件

| 文件 | 测试内容 |
|------|---------|
| `client/components/viewer/layouts/ScrollLayout.test.ts` | 渲染、滚动位置计算、模式切换、zoom、键盘触发 scrollToPage |
| `client/components/viewer/ViewerContent.test.ts` | 键盘事件（←↑→↓Esc）、toolbarHidden、overflow 锁定 |
| `client/components/viewer/layouts/SingleLayout.test.ts` | 渲染、箭头首尾禁用、zoomStyle 应用 |
| `client/components/viewer/layouts/DoubleLayout.test.ts` | 渲染 spread、gap:0、zoomStyle 应用、pan |
| `client/components/viewer/ViewerToolbar.test.ts` | hidden 类切换、toggle 按钮 |

### 4.2 测试关键场景

- `ScrollLayout`: 初始 page>0 时滚动位置正确；IntersectionObserver 不发射 currentPage；Shift+wheel 应用缩放；scrollDisplayMode 切换重置状态
- `ViewerContent`: 键盘 ←/→ 发射正确事件；Esc 发射 close；overflow 在 unmount 后恢复
- `useZoomPan`: panOffset 包含在 zoomStyle 中；pan 边界正确

---

## 5. AGENTS.md 合规

### 5.1 §9.4 Bug 检查流程

本次修复覆盖第 8 条（前端状态：loading、失败、空列表、重复点击、路由参数）。具体：

- **Loading/失败**：Bug 8 — 图片 error 事件处理
- **空列表**：Bug 9 — 边界检查
- **重复点击/路由参数**：Bug 1 — IntersectionObserver 竞争条件修复
- **资源清理**：现有的 `onUnmounted` 清理所有 observer/timer（已验证）

第 1-7 条（输入边界、像素正确性、格式一致性、并发竞态、HTTP 语义、安全输出）聚焦服务端逻辑，不在 viewer 前端组件范围。

### 5.2 §9.5 修复完成验收

每个缓存分离的 bugfix commit 后需执行：

```bash
bun test
git status --short
ls tmp/
ls storage-test-* 2>/dev/null && echo "ERROR: test storage left"
```

`bun lint` 不可执行（项目无 lint 脚本/ESLint 配置），替代检查：`bun run build`（含 `vue-tsc --noEmit` 类型检查）。

最终报告必须包含：修改文件清单、风险分析、验证命令、残余风险。

---

## 6. 文件修改清单

| 文件 | 修改内容 |
|------|---------|
| `client/components/viewer/layouts/ScrollLayout.vue` | Bug 1-15（全部 ScrollLayout 修复） |
| `client/components/viewer/composables/useZoomPan.ts` | Bug 12：panOffset 加入 zoomStyle transform |
| `client/components/viewer/layouts/DoubleLayout.vue` | Bug 13：gap→0；Bug 16：拖拽误触翻页 |
| `client/components/viewer/layouts/SingleLayout.vue` | Bug 16：拖拽误触翻页 |
| `client/components/viewer/ViewerContent.vue` | Bug 14 已修，无额外修改 |
| `client/components/viewer/layouts/ScrollLayout.test.ts` | 新增 |
| `client/components/viewer/ViewerContent.test.ts` | 新增 |
| `client/components/viewer/layouts/SingleLayout.test.ts` | 新增 |
| `client/components/viewer/layouts/DoubleLayout.test.ts` | 新增 |
| `client/components/viewer/ViewerToolbar.test.ts` | 新增 |
| `client/components/viewer/composables/useZoomPan.test.ts` | 追加 zoomStyle+panOffset 测试 |

---

## 7. 验证

### 7.1 自动化

```bash
bun test              # 146+ pass（新增 5 测试文件至少 20 个测试用例）
bun run build         # vue-tsc 类型检查
```

### 7.2 手动检查清单

- [ ] 多页模式（scroll）工具栏不随滚动闪烁
- [ ] 单页模式（scroll）工具栏向下滚动隐藏、向上滚动显示
- [ ] 列表页点击某页打开 ScrollLayout → 正确显示该页而非跳后
- [ ] 键盘 ←/→ 平滑滚动（非跳转）
- [ ] Shift+滚轮 CSS scale 缩放正常，margin 补偿正确
- [ ] Ctrl+滚轮暂时禁用 snap（500ms）
- [ ] scroll-snap 单页模式下吸附正常
- [ ] SingleLayout 放大后拖拽可平移
- [ ] DoubleLayout 放大后拖拽可平移
- [ ] DoubleLayout gap:0 两页紧贴
- [ ] 图片加载失败时不留下损坏状态
