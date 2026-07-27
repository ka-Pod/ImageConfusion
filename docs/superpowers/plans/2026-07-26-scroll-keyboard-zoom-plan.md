# ScrollLayout 键盘 + 缩放修复 — 实施计划

**Goal:** Fix double-key-press bug, add zoom-state keyboard panning, fix scroll lag.

**Files:**
- Modify: `client/components/viewer/layouts/ScrollLayout.vue`

---

### 步骤

1. **删 `programmaticScrollGuard`**
   - 删变量声明
   - 删 watch 里的 guard 判断
   - 删 `scrollToPage` 里设 guard 的代码

2. **加 `onInternalKeyDown`**
   - capture 阶段拦截键盘事件
   - zoomLevel > 1.5 时改微移
   - unmount 时清理

3. **加 `aspect-ratio` 在卡上预占位**
   - 在 `.scroll-page--single` 上加 `aspect-ratio: attr(data-ratio w/h)` 或图片加载后设

4. **验证**
   - `bun test`
   - `cd client && bunx vitest run`
   - 手动：连按键盘、放大微移

---

执行完毕后运行两次测试并手动验收。
