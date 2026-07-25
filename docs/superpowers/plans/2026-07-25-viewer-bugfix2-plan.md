# Viewer Bugfix & Enhancement v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 14 bugs in the viewer and add scroll single-page mode + arrow buttons.

**Architecture:** 7 independent/semi-independent tasks modifying existing files. ScrollLayout receives the largest change set (single-page mode, pagePositions cache, scroll-snap, zoom mode switch to transform). no new files created.

**Tech Stack:** Vue 3 + TypeScript

## Global Constraints

- Shift key activates zoom (not Ctrl)
- `pagePositions` is a plain variable, not a `ref`
- `scroll-snap-type` uses `proximity` not `mandatory`
- Single-page mode page height = `calc(100vh - 52px)`
- Arrow buttons: `position: absolute` inside the layout wrapper, use `v-if` to hide at boundaries
- ScrollLayout zoom mode uses `transform: scale()` not width change

---

## File Map

### Modified files (8)

| File | Task | Bugs |
|------|------|------|
| `client/composables/useSettings.ts` | 1 | 8 |
| `client/components/common/SettingsPanel.vue` | 1 | 8 |
| `client/components/viewer/composables/useZoomPan.ts` | 2 | 1, 2, 4 |
| `client/components/reader/ComicPage.vue` | 3 | 6 |
| `client/pages/ReaderPage.vue` | 3 | 6 |
| `client/components/viewer/layouts/SingleLayout.vue` | 4 | 7, 12 |
| `client/components/viewer/layouts/DoubleLayout.vue` | 5 | 4, 7, 12 |
| `client/components/viewer/ViewerContent.vue` | 6 | 5 |
| `client/components/viewer/layouts/ScrollLayout.vue` | 7 | 3, 8, 9, 10, 11, 13, 14 |

---

### Task 1: useSettings + SettingsPanel — scrollDisplayMode

**Files:**
- Modify: `client/composables/useSettings.ts`
- Modify: `client/components/common/SettingsPanel.vue`

- [ ] **Step 1: Add scrollDisplayMode to Settings type**

In `client/composables/useSettings.ts`:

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
  scrollDisplayMode: 'multi',             // NEW — default multi-page
}
```

- [ ] **Step 2: Add display mode UI to SettingsPanel.vue**

In `client/components/common/SettingsPanel.vue`, after the existing scroll gap input section, add:

```vue
<label class="setting-label">显示模式</label>
<div class="option-row">
  <button
    class="option-btn"
    :class="{ active: settings.scrollDisplayMode === 'multi' }"
    @click="updateSetting('scrollDisplayMode', 'multi')"
  >多页</button>
  <button
    class="option-btn"
    :class="{ active: settings.scrollDisplayMode === 'single' }"
    @click="updateSetting('scrollDisplayMode', 'single')"
  >单页</button>
</div>
```

- [ ] **Step 3: Commit**

```bash
git add client/composables/useSettings.ts client/components/common/SettingsPanel.vue
git commit -m "feat: add scrollDisplayMode setting for single/multi page scroll"
```

---

### Task 2: useZoomPan — Shift key, zoomTarget fix, pan bounds

**Files:**
- Modify: `client/components/viewer/composables/useZoomPan.ts`

- [ ] **Step 1: Apply three changes to useZoomPan.ts**

**Change A — Shift key check in handleWheel:**

```typescript
function handleWheel(e: WheelEvent) {
  if (!e.shiftKey) return               // only respond to Shift+wheel
  e.preventDefault()
  if (zoomMode === 'transform') {
    if (!opts?.zoomTarget?.value) return
    const target = opts.zoomTarget.value
    const rect = target.getBoundingClientRect()
    const origin = calcTransformOrigin(e.clientX, e.clientY, rect)
    lastTransformOrigin.value = origin
  }
  zoomLevel.value = calcZoomLevel(zoomLevel.value, e.deltaY)
  if (opts?.zoomTarget?.value) {
    updateViewportMetrics(opts.zoomTarget.value)
    clampPanOffset()
  }
}
```

**Change B — updateViewportMetrics handles multiple images:**

Replace the `img` querySelector with `querySelectorAll` to sum widths for multi-image layouts:

```typescript
function updateViewportMetrics(target: HTMLElement) {
  const rect = target.getBoundingClientRect()
  viewportWidth = rect.width
  viewportHeight = rect.height
  const imgs = target.querySelectorAll('img')
  if (imgs.length > 0) {
    let totalWidth = 0
    let totalHeight = 0
    imgs.forEach(img => {
      const ir = img.getBoundingClientRect()
      totalWidth += ir.width
      totalHeight = Math.max(totalHeight, ir.height)
    })
    imageWidth = totalWidth / zoomLevel.value
    imageHeight = totalHeight / zoomLevel.value
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/composables/useZoomPan.ts
git commit -m "fix: useZoomPan Shift key, multi-image pan bounds, zoomTarget fix"
```

---

### Task 3: ComicPage + ReaderPage — page-counter position

- [ ] **Step 1: Fix page-counter CSS**

In `client/components/reader/ComicPage.vue`, change `.page-counter` from `position: fixed` to `position: absolute`:

```css
.page-counter {
  position: absolute;
  bottom: 12px;
  right: 12px;
  z-index: 1;
  background: rgba(74, 111, 165, 0.9);
  color: #fff;
  padding: 4px 12px;
  font-size: 0.9rem;
  font-weight: 700;
}
```

- [ ] **Step 2: Add position:relative to reader-content**

In `client/pages/ReaderPage.vue`, add to `.reader-content`:

```css
.reader-content {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  min-height: 0;
  position: relative;     /* NEW — anchor for page-counter */
}
```

- [ ] **Step 3: Commit**

```bash
git add client/components/reader/ComicPage.vue client/pages/ReaderPage.vue
git commit -m "fix: page-counter absolute positioning inside reader-content"
```

---

### Task 4: SingleLayout — arrow buttons

**Files:**
- Modify: `client/components/viewer/layouts/SingleLayout.vue`

- [ ] **Step 1: Add arrow button template and computed properties**

In the `<script>` section, add after `handleClick`:

```typescript
const isFirstPage = computed(() => props.currentPage <= 0)
const isLastPage = computed(() => props.currentPage >= props.totalPages - 1)
```

In the `<template>`, add the arrow buttons — they must avoid conflicting with `@click` on the wrapper. Use `@click.stop` and place them before/after the img so their click events don't propagate:

```vue
<button
  v-if="!isFirstPage"
  class="nav-arrow nav-arrow--prev"
  @click.stop="emit('prevPage')"
>◀</button>
<img ... />
<button
  v-if="!isLastPage"
  class="nav-arrow nav-arrow--next"
  @click.stop="emit('nextPage')"
>▶</button>
```

Add CSS:

```css
.nav-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 48px;
  height: 48px;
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
  line-height: 1;
}
.nav-arrow:hover {
  background: rgba(0,0,0,0.4);
  color: #fff;
}
.nav-arrow--prev { left: 8px; }
.nav-arrow--next { right: 8px; }
```

Also add `position: relative` to `.single-wrapper` so the absolute arrows are positioned relative to it:

```css
.single-wrapper {
  position: relative;   /* NEW */
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: default;
}
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/layouts/SingleLayout.vue
git commit -m "feat: add nav arrow buttons to SingleLayout"
```

---

### Task 5: DoubleLayout — zoom-layer + arrow buttons

**Files:**
- Modify: `client/components/viewer/layouts/DoubleLayout.vue`

- [ ] **Step 1: Restructure template with zoom-layer + arrows**

New template structure:

```vue
<template>
  <div
    ref="spreadRef"
    class="double-wrapper"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
    @mousedown="handleMouseDown"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
    @click="onSpreadClick"
  >
    <div class="double-zoom-layer" :style="zoomStyle">
      <div
        v-for="pageIdx in currentSpread"
        :key="pageIdx"
        class="double-page"
      >
        <img
          :src="pageUrl(pageIdx)"
          class="double-image"
          alt=""
          draggable="false"
        />
      </div>
    </div>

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
  </div>
</template>
```

Add computed properties in `<script>`:

```typescript
const isFirstPage = computed(() => props.currentPage <= 0)
const isLastPage = computed(() => props.currentPage >= props.totalPages - 1)
```

Add CSS:

```css
.double-wrapper {
  position: relative;   /* NEW — arrow anchor */
  /* ... existing */
}

.double-zoom-layer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  height: 100%;
}

.nav-arrow { /* same as SingleLayout */ }
.nav-arrow--prev { left: 8px; }
.nav-arrow--next { right: 8px; }
```

The zoom-layer wraps both pages so `transform: scale()` from useZoomPan applies to both as a single unit.

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/layouts/DoubleLayout.vue
git commit -m "feat: add zoom-layer and nav arrows to DoubleLayout"
```

---

### Task 6: ViewerContent — keyboard + scrollDisplayMode passthrough

**Files:**
- Modify: `client/components/viewer/ViewerContent.vue`

- [ ] **Step 1: Add keyboard listener + scrollDisplayMode prop**

In `<script>`:

```typescript
import { ref, computed, onMounted, onUnmounted } from 'vue'

// ── Keyboard ──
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

Pass `scrollDisplayMode` to ScrollLayout:

```vue
<ScrollLayout
  v-else-if="mode === 'scroll'"
  :page-url="pageUrl"
  :total-pages="internalTotal"
  :current-page="currentPage"
  :scroll-gap="settings.scrollGap"
  :scroll-display-mode="settings.scrollDisplayMode"
  :zoom-mode="zoomMode"
  @update:current-page="currentPage = $event"
/>
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/ViewerContent.vue
git commit -m "feat: add keyboard navigation and scrollDisplayMode passthrough"
```

---

### Task 7: ScrollLayout — pagePositions, single-page mode, zoom, touch

**Files:**
- Modify: `client/components/viewer/layouts/ScrollLayout.vue`

This is the largest task. Changes:

**1. New prop: `scrollDisplayMode`**

```typescript
const props = defineProps<{
  pageUrl: (index: number) => string
  totalPages: number
  currentPage: number
  scrollGap: number
  scrollDisplayMode: 'single' | 'multi'   // NEW
  zoomMode: boolean
}>()
```

**2. pagePositions cache (Bug 3)**

Replace the per-scroll `querySelectorAll` with a cached array:

```typescript
// Plain variable, not a ref — no template rendering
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
```

In `setImgRef`, mark dirty after image load:

```typescript
function setImgRef(el: HTMLImageElement | null, index: number) {
  if (el) {
    imgRefs.value[index] = el
    if (!el.hasAttribute('data-ratio-set')) {
      el.addEventListener('load', () => {
        el.style.aspectRatio = `${el.naturalWidth} / ${el.naturalHeight}`
        positionsDirty = true   // image loaded → positions may have changed
      }, { once: true })
      el.setAttribute('data-ratio-set', '')
    }
  }
}
```

**3. Switch zoom to transform mode (Bug 1+9)**

Replace `useZoomPan({ zoomMode: 'width' })` with `useZoomPan({ zoomTarget: scrollContainer, zoomMode: 'transform' })`:

```typescript
const { handleWheel: zoomWheel, zoomLevel, resetZoom, handleTouchStart, handleTouchMove, handleTouchEnd } =
  useZoomPan({ zoomTarget: scrollContainer, zoomMode: 'transform' })
```

**4. Apply zoom transform to each page (not width)**

In template, when zoomMode is active, add transform+transformOrigin to each `.scroll-page`:

```vue
<div
  v-for="i in totalPages"
  :key="i"
  :data-page-index="i - 1"
  class="scroll-page"
  :class="{
    'scroll-page--single': scrollDisplayMode === 'single',
    'scroll-page--zoomed': zoomMode
  }"
  :style="zoomMode ? {
    transform: `scale(${zoomLevel})`,
    transformOrigin: '50% 50%',
  } : {}"
  :style="{ marginBottom: scrollDisplayMode === 'single' && i < totalPages ? '-80px' : scrollGap + 'px' }"
>
```

Note: there are two `:style` objects — use a single computed style instead:

```vue
:style="pageStyles(i)"
```

With:

```typescript
function pageStyles(i: number) {
  const isSingle = props.scrollDisplayMode === 'single'
  const marginBottom = isSingle && i < props.totalPages ? '-80px' : props.scrollGap + 'px'
  return {
    marginBottom,
    ...(props.zoomMode ? {
      transform: `scale(${zoomLevel})`,
      transformOrigin: '50% 50%',
    } : {}),
  }
}
```

**5. Single-page mode CSS classes**

Apply `scroll-container--single` on the container and `scroll-page--single` on pages when `scrollDisplayMode === 'single'`:

```css
.scroll-container--single {
  scroll-snap-type: y proximity;
}

.scroll-page--single {
  height: calc(100vh - 52px);
  scroll-snap-align: start;
}
.scroll-page--single:last-child {
  margin-bottom: 0;
}
```

**6. Touch event binding**

Add to container:

```vue
@touchstart="handleTouchStart"
@touchmove="handleTouchMove"
@touchend="handleTouchEnd"
```

**7. Mode switch reset**

```typescript
watch(() => props.scrollDisplayMode, () => {
  resetZoom()
  if (scrollContainer.value) scrollContainer.value.scrollTop = 0
})
```

- [ ] **Step 1: Apply all changes to ScrollLayout.vue**

Read the current file, then apply all the changes above to create the updated component.

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/layouts/ScrollLayout.vue
git commit -m "feat: ScrollLayout pagePositions cache, single-page mode, zoom transform, touch"
```

---

## Verification

```bash
cd client && bun test
```

Expected: all existing tests pass.

### Manual checklist

- [ ] "缩放中" mode: Shift+wheel zooms with cursor anchoring
- [ ] Ctrl+wheel does NOT trigger zoom (normal scroll)
- [ ] Scroll mode fast scrolling: no jank
- [ ] Double mode zoom: both images scale as one unit with clamped pan
- [ ] ←↑↓→ Esc: all work, Esc closes viewer
- [ ] page-counter visible at reader-content bottom-right
- [ ] Single/Double: ◀▶ buttons appear, hidden at first/last page
- [ ] Scroll single-page mode: pages fill viewport minus toolbar, 80px peek
- [ ] Scroll single-page: smooth snap via proximity
- [ ] Single-page mode zoomed: free scrolling (no forced snap)
- [ ] Switch single/multi: scroll resets to top
- [ ] Touch pinch zoom works
- [ ] Settings "显示模式" option present and functional
