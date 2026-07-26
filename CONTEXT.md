# ImageConfusion — Domain Glossary

这个 glossary 定义了 ImageConfusion 阅读器的领域术语。概念涉及三种阅读布局模式、ScrollLayout 的双态设计以及 zoom/scroll 交互模型。

## Terms

### Viewer mode (阅读模式)

用户选择的图片浏览方式，全局设定（非单漫画覆盖）。

| Mode | Layout | 导航方式 | 缩放方式 |
|------|--------|----------|----------|
| `single` | SingleLayout | 点击左/右半页翻页 | `transform: scale()` 跟随光标 |
| `scroll` | ScrollLayout | 滚轮上下滚动翻页 | `width %`（multi）/ `transform: scale()`（single） |
| `double` | DoubleLayout | 点击左/右半页翻跨页 | `transform: scale()` 跟随光标 |

**区分：** single vs scroll 的区别是导航方式——single 是左右的（点击），scroll 是上下的（滚动）。两种交互根需求不同。

### Scroll display mode (滚动显示模式)

仅在 `mode === 'scroll'` 时生效的控制开关，决定页面的布局尺寸和缩放方式。**用户可以在工具栏快速切换。**

| Mode | 每页高度 | 滚动行为 | 缩放方式 |
|------|----------|----------|----------|
| `multi`（多页） | 内容自适应 | 自由滚动 | width 百分比（改变文档流） |
| `single`（单页） | `calc(100vh - 52px)` | scroll-snap mandatory 吸附 | `transform: scale()` 跟随光标 |

### Single-page gap and peek (单页间距 + 页缘预览)

single 模式下，视口内同时呈现三页的部分内容：

```
┌─ 前页底部（露出一部分） ─┐  ← peek：可见上一页的内容边缘
│                           │
├─ 空隙 ────────────────────┤  ← 可见间距
│                           │
│    当前完整 → 居中        │  ← 当前页，object-fit contain
│                           │
├─ 空隙 ────────────────────┤  ← 可见间距
│                           │
├─ 后页顶部（露出一部分） ──┤  ← peek：可见下一页的内容边缘
└───────────────────────────┘
```

实现方式：每个 `.scroll-page--single` 高度为 `calc(100vh - 52px)`，图片在页面内用 flexbox 居中（`align-items: center; justify-content: center`），图片本身通过 `object-fit: contain` 和 `max-height` 约束不占满整个页面。页间通过负 margin（如 `-80px`）重叠，使相邻页的顶部/底部在空隙中露出，形成 peek 效果。**scrollGap 设置在此模式下控制图片在页内的留白空间，而非页间距。**

scroll-snap mandatory 保证用户停止滚动时吸附到某页，不会停在两页的 peek 重叠区。

### Scroll gap (`scrollGap`)

滚动模式下各页之间的像素间距。范围 0-80px，默认 16px。**仅 multi 模式有效**，single 模式下使用固定 -80px 负 margin 来产生 peek-a-boo 效果。

### Zoom mode (缩放模式 / 双态)

**只在 ScrollLayout 中存在**，由工具栏"滚动中/缩放中"按钮切换。这是一个**交互模式开关**，控制滚轮和拖拽的行为：

| 状态 | 滚轮操作 | 拖拽 |
|------|----------|------|
| **滚动中**（默认） | 页面滚动 | 滚动容器 |
| **缩放中** | 缩放图片 | 平移图片 |

切换时 `resetZoom()`（缩放回 1×），但**不归零 scrollTop**。

### 切换一致性规则

| 切换行为 | zoom 重置? | scrollTop 重置? | 行为 |
|----------|-----------|----------------|------|
| `zoomMode` 切换（工具栏按钮） | ✅ resetZoom | ❌ 保留位置 | 模式切换时定位当前页（取页面位置缓存中最靠近 scrollCenter 的页，跳转其 offsetTop） |
| `scrollDisplayMode` 切换 | ✅ resetZoom | ❌ 保留位置 | 同上，定位当前页而非跳回顶部 |

### Zoom system (缩放系统)

两种缩放方案：

1. **Transform zoom** — `transform: scale(n)`，transform-origin **跟随光标位置**。用于 SingleLayout、DoubleLayout 和 ScrollLayout 的 single 模式。不改变文档流。Zoom range: [0.5, 5]。

2. **Width zoom** — 改变 `<img>` 的 `width %`。仅用于 ScrollLayout 的 multi 模式。改变文档流 → scrollbar 自适应。Transform origin 固定 `50% 50%`（width zoom 无法设置基于光标的 transform origin）。

### Viewer toolbar (查看器工具栏)

固定顶部，高度 52px，`z-index: 9999`。背景 `#000`。包含：
- 关闭按钮（✕）
- 页面指示器（`当前页+1 / 总页数`）
- scroll 模式专用：M 按钮（滚动中/缩放中切换）
- scroll 模式专用：单页/多页切换（scrollDisplayMode 快速切换）

所有布局的内容区通过 `padding-top: 52px` 避免被工具栏遮挡。

### Memory window (图片内存窗口)

所有 ScrollLayout 共用的图片加载/卸载管理策略。`reconcileImages(centerIdx)` 在 scroll 节流中执行。

| 距中心距离 | 行为 |
|-----------|------|
| 0–3 | 已加载，`fetchPriority="high"` |
| 4–15 | 已加载，`fetchPriority="low"` |
| 16–25 | 占位空间保留，src 暂不设置 |
| 26+ | src 清空释放内存 |

通过 `requestAnimationFrame` 节流，快速滚动时偏移 < 1 页的帧跳过（避免快速 fling 时逐帧全量扫描）。

multi 模式下配合 `content-visibility: auto` 控制浏览器渲染。single 模式下图片全部设有 src 但通过内存窗口管理加载优先级（`loading="lazy"` 作为浏览器级后盾——已通过内存窗口设置 src 的图片不会被 lazy 阻挡，因为 `src` 已设且不在可视区外的懒加载范围内）。

### Page tracking (当前页追踪)

ScrollLayout 通过双机制确定当前页：

1. **IntersectionObserver** — `rootMargin: '-52px 0px 0px 0px'`（对齐工具栏下方），`threshold: 0.1`。页进入交点时触发 `update:currentPage`。
2. **Throttled scroll 计算** — 使用 `pagePositions` 缓存计算距视口中心最近的页面，精确追踪。

scroll-snap 使用 `mandatory`（非 `proximity`），确保停止时必然吸附到某页。

### Page positions cache (页面位置缓存)

`{top, height, index}[]` 缓存。避免每帧 `querySelectorAll`。`positionsDirty` 在图片加载、displayMode 切换、页面结构变化时设为 `true`。

### currentPage 监听滚动

ScrollLayout 须设 `watch(() => props.currentPage)` 在 currentPage 被外部改变时（如键盘 `← →` 导航）执行 `scrollToPage(currentPage)`。当前为缺失功能。

键盘导航表现：

| 模式 | ← | → | 备注 |
|------|---|---|------|
| single | prevPage | nextPage | 正常 |
| scroll | ❌ 不生效 | ❌ 不生效 | 需靠 watch + scrollToPage 修复 |
| double | prevPage（跨页） | nextPage（跨页） | 每次按移动一页 |

### Touch interaction (触控交互)

- **单指滑动：** 上下翻页（等同滚轮 scroll）。通过容器 `overflow-y: auto` 的浏览器原生 touch scroll + scroll-snap mandatory 实现。
- **双指缩放：** `touchstart`/`touchmove` 两指距离 delta → zoom step。步进系数 0.5。
- **与桌面双态独立：** 触控没有独立的"滚动中/缩放中"开关——单指翻页、双指缩放同时有效。

### Zoom reset (双击重置)

所有模式下双击图片重置缩放为 1×。根据 DOM 事件顺序，dblclick 触发前会自然触发两次 click。不是 bug。

### Keyboard navigation (键盘导航)

查看器打开时全局监听：

| 键 | 行为 |
|----|------|
| `←` / `↑` | 上一页 |
| `→` / `↓` | 下一页 |
| `Esc` | 关闭查看器 |

scroll 模式下需要 `watch(currentPage)` + `scrollToPage()` 来响应键盘触发的页码变化。

### totalPages 生命周期

`totalPages` 在服务器解析 ZIP 时即可确定。不是流式增长。ViewerContent 和 ScrollLayout 中已有的 MutationObserver / watch(totalPages) 动态页面添加代码属于流式解密特性的残留，实际场景中 totalPages 是静态值。

### Viewer模式的完整对比

```
                ┌─────────────────────────────────────────────────┐
                │                ViewerContent                     │
                │  (props: mode, comicId, startPage, totalPages)   │
                └────┬──────────────┬──────────────────┬───────────┘
                     │              │                  │
               mode='single'  mode='scroll'       mode='double'
                     │              │                  │
               ┌─────▼─────┐ ┌──────▼───────┐  ┌──────▼──────┐
               │SingleLayout│ │ ScrollLayout │  │DoubleLayout │
               │            │ │              │  │             │
               │ 点击翻页    │ │ 滚轮滚动      │  │ 点击翻跨页   │
               │ transform  │ │              │  │ transform  │
               │ zoom       │ │ ┌──────────┐ │  │ zoom       │
               │            │ │ │displayMode│ │  │            │
               │            │ │ │ single    │ │  │            │
               │            │ │ │ multi     │ │  │            │
               │            │ │ └──────────┘ │  │            │
               └────────────┘ └──────────────┘  └─────────────┘

ScrollLayout 内部状态：zoomMode (滚动中/缩放中) + scrollDisplayMode (单页/多页)
```
