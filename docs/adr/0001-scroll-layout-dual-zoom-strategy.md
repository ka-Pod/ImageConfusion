# ADR-0001: ScrollLayout 双模缩放策略

**Date:** 2026-07-25

## Context

ScrollLayout 支持两种显示模式：`multi`（连续多页）和 `single`（单页吸附）。需要决定每种模式下图片缩放的技术方案。候选方案：

- **Transform zoom:** 使用 `transform: scale(n)` 配合 `transform-origin`。缩放不改变文档流，scrollbar 长度不变。
- **Width zoom:** 改变 `<img>` 的 `width` 百分比。缩放改变文档流，scrollbar 随缩放自适应调整。

初始原型的 ScrollLayout 只有 multi 模式，使用 width zoom。single 模式是后续添加的。

## Decision

**同一 ScrollLayout 组件内采用双轨缩放策略：**

- **`multi` 模式 → Width zoom**。`<img>` 的 `width` 设为 `100 * zoomLevel %`。图片在文档流中自然缩放，scrollbar 随缩放增长/缩短，浏览器原生滚动可用。
- **`single` 模式 → Transform zoom**。使用 `transform: scale(n)`，原点固定 `50% 50%`。页面固定为视口高度，缩放不影响页面布局。

## Rationale

multi 模式用 width zoom 的理由：
- 用户滚动的是一长串图片，期望缩放后看到更多/更少内容时 scrollbar 反映实际内容量。
- width zoom 不会产生像素模糊或溢出问题。
- ScrollLayout 原有的 `useZoomPan` 已针对 width zoom 实现。

single 模式用 transform zoom 的理由：
- 每个页面固定高度 `calc(100vh - 52px)`，页面之间通过 `scroll-snap` 无缝衔接。如果用 width zoom，图片缩小后页面内会留下空白区域，破坏单页体验。
- Transform zoom 让图片在页面容器内缩放，保持页面充满视口的效果。
- 与 SingleLayout 的缩放方式一致（SingleLayout 也是 transform zoom），减少认知切换成本。

## Consequences

- 同一个 `zoomLevel` ref 被两种不同方式消费：multi 通过 `width` 计算，single 通过 `transform` 计算。
- Single 模式下 scrollbar 长度不受缩放影响（合理，因为单页模式下 scrollbar 反映页面数量而非内容量）。
- Multi 模式下 transform origin 固定在 `50% 50%` 而非跟随光标（因为 width zoom 无法设置基于光标的 transform origin）。
- 如需统一两种策略，需要重构整个缩放流水线，目前双轨方案成本最低。

## Alternatives considered

1. **全部使用 transform zoom** — 放弃 scrollLayout 直接 `transform: scale()` 整个容器。问题：容器内容缩放后 scrollbar 不变，用户无法通过滚动条感知实际位置，大规模页面下 overflow 处理复杂。

2. **全部使用 width zoom + scroll-snap** — 在 single 模式下试过，图片缩放后无法填满视口高度，scroll-snap 吸附位置错乱。

3. **single 模式直接用 SingleLayout** — 避免重复实现，但失去 scroll 模式下"多页 ↔ 单页"即时切换的用户体验。
