# ScrollLayout Bugfix 4 — 实施计划

**Goal:** Fix 4 bugs: zoom page jump, scrollbar+keyboard conflict, multi-page zoom overlap, rapid keyboard jitter.

**Files:**
- Modify: `client/components/viewer/layouts/ScrollLayout.vue`
- Modify: `client/components/viewer/layouts/ScrollLayout.vitest.ts`

---

### 步骤

1. **onInternalKeyDown 扩为全部箭头键拦截**
   - 不再只拦截 `zoomLevel > 1.5`
   - 正常翻页：直接 scrollToPage + emit + reconcileImages
   - 放大微移：保持原有逻辑
   - 加 `keyboardActive` 标记

2. **watch 加 keyboardActive 跳过**
   - 优先检查 `keyboardActive`，跳过二次 scrollToPage

3. **zoom handler 加 beforeZoomIdx 记录**
   - zoom 前算当前页 → zoom 后 scrollToPage(beforeZoomIdx)

4. **zoom handler else 分支恢复 scrollGap**
   - zoom ≤ 1 时恢复 `card.style.marginBottom = props.scrollGap + 'px'`

5. **写测试**
   - 键盘 up/down 发射正确页数
   - 键盘边界（首页/末页）
   - Shift+wheel 应用 scale 变换
   - zoom 后 snap 禁用

6. **验证**
   - `bun test`
   - `cd client && bunx vitest run`
