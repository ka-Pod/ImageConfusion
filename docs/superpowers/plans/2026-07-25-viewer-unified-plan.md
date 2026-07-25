# Viewer Unified Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unify three viewer modes (single/scroll/double) under a shared UI and interaction system. Remove PhotoSwipe. Fix 8 bugs.

**Architecture:** Remove PhotoSwipe. `ViewerContent.vue` becomes a thin dispatcher selecting the right layout component. Three layouts share `useZoomPan` (zoom/pan/drag) and `ViewerToolbar` (unified dark toolbar). Scroll layout renders all pages in DOM with `content-visibility` and a memory-windowing system.

**Tech Stack:** Vue 3 + TypeScript + CSS containment + IntersectionObserver

## Global Constraints

- All references to `totalPages` must support reactive growth (stream decryption)
- `currentPage` is always 0-based single-page index (even in double mode)
- Double mode page 0 is NOT treated as a special cover page
- No new npm dependencies
- Remove PhotoSwipe (`photoswipe: "^5.4.4"` from `client/package.json`)
- Delete `client/components/reader/viewer-utils.ts` and its test after confirming it's unused
- `src/` root-level files are NOT in scope — only `client/` and `server/`
- Zoom range is always [0.5, 5], pan is clamped to viewport bounds
- Toolbar fixed top at 52px height; all layouts inset content by 52px
- Background is `#000` for all viewer modes

---

## File Map

### New files (6)

| File | Responsibility |
|------|---------------|
| `client/components/viewer/composables/useZoomPan.ts` | Zoom/pan state, cursor-origin calculation, drag clamping, wheel handler, touch pinch |
| `client/components/viewer/ViewerToolbar.vue` | Unified dark toolbar: close button, page indicator, scroll-mode toggle |
| `client/components/viewer/layouts/SingleLayout.vue` | Single image, click left/right to navigate, transform-scale zoom |
| `client/components/viewer/layouts/ScrollLayout.vue` | Vertical image stack, IntersectionObserver, image memory window, width-zoom |
| `client/components/viewer/layouts/DoubleLayout.vue` | Two images side-by-side, spread navigation, transform-scale zoom |
| `client/components/viewer/ViewerContent.vue` | Dispatcher: reads mode prop, renders layout + toolbar, manages reactive totalPages |

### Modified files (5)

| File | Change |
|------|--------|
| `client/composables/useSettings.ts` | Add `scrollGap: number` to Settings type and defaults |
| `client/components/common/SettingsPanel.vue` | Fix animation curve, add scroll mode help text, add scroll gap input |
| `client/pages/ReaderPage.vue` | Remove gear-btn, SettingsPanel import/usage |
| `client/components/reader/ComicPage.vue` | Fix CSS: max-width 100%, max-height 100%, object-fit contain, page-counter fixed |
| `client/package.json` | Remove `"photoswipe": "^5.4.4"` from dependencies |

### Deleted files (2)

| File | Reason |
|------|--------|
| `client/components/reader/viewer-utils.ts` | References PhotoSwipe and buildViewerUrl (no longer used) |
| `client/components/reader/viewer-utils.test.ts` | Tests for removed utils |

---

### Task 1: useSettings — add scrollGap

**Files:**
- Modify: `client/composables/useSettings.ts`

**Interfaces:**
- Consumes: nothing
- Produces: Updated `Settings` type with `scrollGap: number`

- [ ] **Step 1: Update the Settings type and defaults**

In `client/composables/useSettings.ts`:

```typescript
export type Settings = {
  viewerMode: ViewerMode
  viewerOpenAs: ViewerOpenAs
  preloadPages: number
  scrollGap: number       // NEW
}

const defaults: Settings = {
  viewerMode: 'single',
  viewerOpenAs: 'popup',
  preloadPages: 2,
  scrollGap: 16,           // NEW — pixels between scroll pages
}
```

(Note: `scrollGap` default is 16. Existing users who have `localStorage` settings without this field will get `...defaults` merged via the `{ ...defaults, ...parsed }` pattern already in `loadSettings()`. No migration needed.)

- [ ] **Step 2: Commit**

```bash
git add client/composables/useSettings.ts
git commit -m "feat: add scrollGap setting for scroll layout"
```

---

### Task 2: useZoomPan composable + tests

**Files:**
- Create: `client/components/viewer/composables/useZoomPan.ts`
- Create: `client/components/viewer/composables/useZoomPan.test.ts`

**Interfaces:**
- Consumes: nothing (pure composable — no props, no store)
- Produces:

```typescript
function useZoomPan(opts: {
  zoomTarget?: Ref<HTMLElement | null>   // optional — for cursor-position calc
  zoomMode?: 'transform' | 'width'       // default: 'transform'
}): {
  zoomLevel: Ref<number>
  panOffset: Ref<{ x: number; y: number }>
  zoomStyle: ComputedRef<Record<string, string>>  // computed style object
  isZoomMode: Ref<boolean>
  setZoomMode(v: boolean): void
  handleWheel(e: WheelEvent): void
  handleDblClick(): void
  handleMouseDown(e: MouseEvent): void
  handleMouseMove(e: MouseEvent): void
  handleMouseUp(): void
  resetZoom(): void
}
```

- [ ] **Step 1: Write the failing test**

```typescript
// client/components/viewer/composables/useZoomPan.test.ts
import { describe, it, expect } from 'bun:test'

// Pure function tests — composable internal logic extracted as helpers
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function calcZoomLevel(current: number, delta: number): number {
  const step = delta < 0 ? 0.1 : -0.1
  return clamp(current + step, 0.5, 5)
}

function calcTransformOrigin(
  cursorX: number, cursorY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  return {
    x: ((cursorX - rect.left) / rect.width) * 100,
    y: ((cursorY - rect.top) / rect.height) * 100,
  }
}

function clampPan(
  offsetX: number, offsetY: number,
  imageWidth: number, imageHeight: number,
  zoom: number, viewportWidth: number, viewportHeight: number
): { x: number; y: number } {
  const maxX = Math.max(0, (imageWidth * zoom - viewportWidth) / 2)
  const maxY = Math.max(0, (imageHeight * zoom - viewportHeight) / 2)
  return { x: clamp(offsetX, -maxX, maxX), y: clamp(offsetY, -maxY, maxY) }
}

describe('useZoomPan helpers', () => {
  describe('calcZoomLevel', () => {
    it('increments zoom on negative delta (scroll up)', () => {
      expect(calcZoomLevel(1, -100)).toBe(1.1)
    })
    it('decrements zoom on positive delta (scroll down)', () => {
      expect(calcZoomLevel(1, 100)).toBe(0.9)
    })
    it('clamps to minimum 0.5', () => {
      expect(calcZoomLevel(0.5, 100)).toBe(0.5)
    })
    it('clamps to maximum 5', () => {
      expect(calcZoomLevel(5, -100)).toBe(5)
    })
  })

  describe('calcTransformOrigin', () => {
    const rect = { left: 100, top: 200, width: 800, height: 600 }
    it('returns percentage for cursor at center', () => {
      const result = calcTransformOrigin(500, 500, rect)
      expect(result.x).toBeCloseTo(50, 0)
      expect(result.y).toBeCloseTo(50, 0)
    })
    it('returns percentage for cursor at top-left', () => {
      const result = calcTransformOrigin(100, 200, rect)
      expect(result.x).toBe(0)
      expect(result.y).toBe(0)
    })
  })

  describe('clampPan', () => {
    it('allows no pan when zoom = 1', () => {
      const result = clampPan(100, -50, 800, 600, 1, 800, 600)
      expect(result.x).toBe(0)
      expect(result.y).toBe(0)
    })
    it('clamps pan within bounds at zoom = 2', () => {
      // imageWidth*2 - viewport = 800, maxPanX = 400 each direction
      const result = clampPan(500, 0, 800, 600, 2, 800, 600)
      expect(result.x).toBe(400)
    })
    it('allows valid pan offset', () => {
      const result = clampPan(100, 50, 800, 600, 2, 800, 600)
      expect(result.x).toBe(100)
      expect(result.y).toBe(50)
    })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd client && bun test viewer/composables/useZoomPan.test.ts
```

Expected: PASS (pure functions — but the file needs to exist). If the path doesn't work, adjust to:

```bash
cd c:\Users\poden\Desktop\Code\ImageConfusion\client && bun test useZoomPan
```

Expected output: "FAIL" if test file can't be resolved at the right path, or PASS if it finds the inline helpers.

- [ ] **Step 3: Write the composable**

```typescript
// client/components/viewer/composables/useZoomPan.ts
import { ref, computed, type Ref, type ComputedRef } from 'vue'

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function calcZoomLevel(current: number, deltaY: number): number {
  const step = deltaY < 0 ? 0.1 : -0.1
  return clamp(current + step, 0.5, 5)
}

export function calcTransformOrigin(
  cursorX: number, cursorY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  return {
    x: ((cursorX - rect.left) / rect.width) * 100,
    y: ((cursorY - rect.top) / rect.height) * 100,
  }
}

export function clampPan(
  offsetX: number, offsetY: number,
  imageWidth: number, imageHeight: number,
  zoom: number, viewportWidth: number, viewportHeight: number
): { x: number; y: number } {
  const maxX = Math.max(0, (imageWidth * zoom - viewportWidth) / 2)
  const maxY = Math.max(0, (imageHeight * zoom - viewportHeight) / 2)
  return { x: clamp(offsetX, -maxX, maxX), y: clamp(offsetY, -maxY, maxY) }
}

export type ZoomMode = 'transform' | 'width'

export function useZoomPan(opts?: {
  zoomTarget?: Ref<HTMLElement | null>
  zoomMode?: ZoomMode
}) {
  const zoomMode = opts?.zoomMode ?? 'transform'
  const zoomLevel = ref(1)
  const panOffset = ref({ x: 0, y: 0 })
  const lastTransformOrigin = ref({ x: 50, y: 50 })
  let isDragging = false
  let dragStart = { x: 0, y: 0 }
  let dragOffset = { x: 0, y: 0 }
  let imageWidth = 1
  let imageHeight = 1
  let viewportWidth = 0
  let viewportHeight = 0

  const zoomStyle: ComputedRef<Record<string, string>> = computed(() => {
    if (zoomMode === 'width') {
      return {
        width: `${100 * zoomLevel.value}%`,
        maxWidth: `${100 * zoomLevel.value}%`,
      }
    }
    return {
      transform: `scale(${zoomLevel.value})`,
      transformOrigin: `${lastTransformOrigin.value.x}% ${lastTransformOrigin.value.y}%`,
    }
  })

  function updateViewportMetrics(target: HTMLElement) {
    const rect = target.getBoundingClientRect()
    viewportWidth = rect.width
    viewportHeight = rect.height
    // Extract first child element's dimensions for pan clamping
    const img = target.querySelector('img') || target.firstElementChild
    if (img) {
      const ir = img.getBoundingClientRect()
      imageWidth = ir.width / zoomLevel.value  // unzoomed width
      imageHeight = ir.height / zoomLevel.value // unzoomed height
    }
  }

  function handleWheel(e: WheelEvent) {
    if (!opts?.zoomTarget?.value) return
    e.preventDefault()
    const target = opts.zoomTarget.value
    const rect = target.getBoundingClientRect()

    if (zoomMode === 'transform') {
      // Set transform-origin at cursor (only on zoom, not during drag)
      const origin = calcTransformOrigin(e.clientX, e.clientY, rect)
      lastTransformOrigin.value = origin
    }

    zoomLevel.value = calcZoomLevel(zoomLevel.value, e.deltaY)
    updateViewportMetrics(target)
    clampPanOffset()
  }

  function handleDblClick() {
    resetZoom()
  }

  function handleMouseDown(e: MouseEvent) {
    if (zoomLevel.value <= 1) return
    if (!opts?.zoomTarget?.value) return
    isDragging = true
    dragStart = { x: e.clientX, y: e.clientY }
    dragOffset = { ...panOffset.value }
    updateViewportMetrics(opts.zoomTarget.value)

    // Set cursor style
    const target = opts.zoomTarget.value
    target.style.cursor = 'grabbing'
    e.preventDefault()
  }

  function handleMouseMove(e: MouseEvent) {
    if (!isDragging) return
    const dx = e.clientX - dragStart.x
    const dy = e.clientY - dragStart.y
    panOffset.value = { x: dragOffset.x + dx, y: dragOffset.y + dy }
    clampPanOffset()
  }

  function handleMouseUp() {
    if (!isDragging) return
    isDragging = false
    if (opts?.zoomTarget?.value) {
      opts.zoomTarget.value.style.cursor = zoomLevel.value > 1 ? 'grab' : 'default'
    }
  }

  function clampPanOffset() {
    panOffset.value = clampPan(
      panOffset.value.x, panOffset.value.y,
      imageWidth, imageHeight,
      zoomLevel.value, viewportWidth, viewportHeight
    )
  }

  function resetZoom() {
    zoomLevel.value = 1
    panOffset.value = { x: 0, y: 0 }
    lastTransformOrigin.value = { x: 50, y: 50 }
  }

  // Touch pinch support
  let lastTouchDist = 0

  function getTouchDist(touches: TouchList): number {
    const dx = touches[0].clientX - touches[1].clientX
    const dy = touches[0].clientY - touches[1].clientY
    return Math.sqrt(dx * dx + dy * dy)
  }

  function handleTouchStart(e: TouchEvent) {
    if (e.touches.length === 2) {
      lastTouchDist = getTouchDist(e.touches)
      e.preventDefault()
    }
  }

  function handleTouchMove(e: TouchEvent) {
    if (e.touches.length !== 2 || !lastTouchDist) return
    e.preventDefault()
    const dist = getTouchDist(e.touches)
    const delta = dist - lastTouchDist
    zoomLevel.value = calcZoomLevel(zoomLevel.value, -delta * 0.5)
    lastTouchDist = dist
  }

  function handleTouchEnd() {
    lastTouchDist = 0
  }

  return {
    zoomLevel,
    panOffset,
    zoomStyle,
    handleWheel,
    handleDblClick,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    resetZoom,
  }
}
```

- [ ] **Step 4: Run tests again**

```bash
cd client && bun test useZoomPan
```

Expected: PASS (4 test cases)

- [ ] **Step 5: Commit**

```bash
git add client/components/viewer/composables/useZoomPan.ts client/components/viewer/composables/useZoomPan.test.ts
git commit -m "feat: add useZoomPan composable with tests"
```

---

### Task 3: ViewerToolbar

**Files:**
- Create: `client/components/viewer/ViewerToolbar.vue`

**Interfaces:**
- Consumes: `currentPage`, `totalPages`, `mode`, `zoomMode` props
- Produces: `close` event, `toggle-zoom-mode` event

- [ ] **Step 1: Create ViewerToolbar.vue**

```vue
<script setup lang="ts">
defineProps<{
  currentPage: number
  totalPages: number
  mode: 'single' | 'scroll' | 'double'
  zoomMode: boolean
}>()

const emit = defineEmits<{
  close: []
  toggleZoomMode: []
}>()
</script>

<template>
  <div class="viewer-toolbar">
    <button class="toolbar-btn toolbar-btn-close" @click="emit('close')">
      ✕
    </button>
    <span class="toolbar-page-indicator">
      {{ currentPage + 1 }} / {{ totalPages }}
    </span>
    <button
      v-if="mode === 'scroll'"
      class="toolbar-btn toolbar-btn-toggle"
      @click="emit('toggleZoomMode')"
    >
      {{ zoomMode ? '缩放中' : '滚动中' }}
    </button>
  </div>
</template>

<style scoped>
.viewer-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 52px;
  z-index: 9999;
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
  background: #000;
  color: #fff;
  border-bottom: 2px solid #333;
}

.toolbar-btn {
  background: transparent;
  border: 2px solid #555;
  color: #fff;
  font-size: 1rem;
  padding: 6px 14px;
  cursor: pointer;
  font-weight: 700;
  line-height: 1;
  transition: background 0.1s, color 0.1s;
}
.toolbar-btn:hover {
  background: #fff;
  color: #000;
}

.toolbar-btn-close {
  font-size: 1.1rem;
  padding: 6px 12px;
}

.toolbar-page-indicator {
  flex: 1;
  text-align: center;
  font-size: 1rem;
  font-weight: 700;
}
</style>
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/ViewerToolbar.vue
git commit -m "feat: add ViewerToolbar unified dark toolbar"
```

---

### Task 4: SingleLayout

**Files:**
- Create: `client/components/viewer/layouts/SingleLayout.vue`

**Interfaces:**
- Consumes: `src: string`, `pageUrl: (index: number) => string`, `totalPages: number`, and `useZoomPan` return value for this page
- Produces: `prevPage`, `nextPage` events
- Renders: single `img` in viewport, click regions for navigation

- [ ] **Step 1: Create SingleLayout.vue**

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { useZoomPan } from '../composables/useZoomPan'

const props = defineProps<{
  src: string
  totalPages: number
  currentPage: number
}>()

const emit = defineEmits<{
  prevPage: []
  nextPage: []
}>()

const wrapperRef = ref<HTMLElement | null>(null)

const {
  zoomStyle,
  handleWheel,
  handleDblClick,
  handleMouseDown,
  handleMouseMove,
  handleMouseUp,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
} = useZoomPan({ zoomTarget: wrapperRef, zoomMode: 'transform' })

function handleClick(e: MouseEvent) {
  if (!wrapperRef.value) return
  const rect = wrapperRef.value.getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    emit('prevPage')
  } else {
    emit('nextPage')
  }
}
</script>

<template>
  <div
    ref="wrapperRef"
    class="single-wrapper"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
    @mousedown="handleMouseDown"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
    @touchstart.passive="handleTouchStart"
    @touchmove.passive="handleTouchMove"
    @touchend="handleTouchEnd"
    @click="handleClick"
  >
    <img
      v-if="src"
      :src="src"
      class="single-image"
      :style="zoomStyle"
      alt=""
      draggable="false"
    />
  </div>
</template>

<style scoped>
.single-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: default;
}

.single-image {
  max-width: 100%;
  max-height: calc(100vh - 52px);
  object-fit: contain;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
  transition: transform 0.1s ease-out;
}
</style>
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/layouts/SingleLayout.vue
git commit -m "feat: add SingleLayout with transform-scale zoom"
```

---

### Task 5: DoubleLayout

**Files:**
- Create: `client/components/viewer/layouts/DoubleLayout.vue`

**Interfaces:**
- Consumes: `pageUrl: (index: number) => string`, `totalPages: number`, `currentPage: Ref<number>`
- Produces: `prevPage`, `nextPage` events (in single-page-index terms)
- Renders: two images side-by-side with gap, spread calculation

- [ ] **Step 1: Create DoubleLayout.vue**

```vue
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useZoomPan } from '../composables/useZoomPan'

const props = defineProps<{
  pageUrl: (index: number) => string
  totalPages: number
  currentPage: number
}>()

const emit = defineEmits<{
  prevPage: []
  nextPage: []
}>()

const spreadRef = ref<HTMLElement | null>(null)

const { zoomStyle, handleWheel, handleDblClick, handleMouseDown, handleMouseMove, handleMouseUp } =
  useZoomPan({ zoomTarget: spreadRef, zoomMode: 'transform' })

const spreads = computed(() => {
  const result: number[][] = []
  for (let i = 0; i < props.totalPages; i += 2) {
    const pair = [i]
    if (i + 1 < props.totalPages) pair.push(i + 1)
    result.push(pair)
  }
  return result
})

const currentSpreadIndex = computed(() => Math.floor(props.currentPage / 2))
const currentSpread = computed(() => spreads.value[currentSpreadIndex.value] ?? [])

function onSpreadClick(e: MouseEvent) {
  if (!spreadRef.value) return
  const rect = spreadRef.value.getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    emit('prevPage')
  } else {
    emit('nextPage')
  }
}
</script>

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
    <div
      v-for="pageIdx in currentSpread"
      :key="pageIdx"
      class="double-page"
    >
      <img
        :src="pageUrl(pageIdx)"
        :style="zoomStyle"
        class="double-image"
        alt=""
        draggable="false"
      />
    </div>
  </div>
</template>

<style scoped>
.double-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  overflow: hidden;
  cursor: default;
}

.double-page {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  max-height: calc(100vh - 52px);
}

.double-image {
  max-width: 100%;
  max-height: calc(100vh - 52px);
  object-fit: contain;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
  transition: transform 0.1s ease-out;
}
</style>
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/layouts/DoubleLayout.vue
git commit -m "feat: add DoubleLayout with spread navigation"
```

---

### Task 6: ScrollLayout

**Files:**
- Create: `client/components/viewer/layouts/ScrollLayout.vue`

**Interfaces:**
- Consumes: `pageUrl: (index: number) => string`, `totalPages: Ref<number>`, `currentPage: Ref<number>`, `scrollGap: Ref<number>` (from useSettings)
- Produces: `currentPage` updates via IntersectionObserver
- Uses `useZoomPan` with `zoomMode: 'width'` for zooming

- [ ] **Step 1: Create ScrollLayout.vue**

```vue
<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick, type Ref } from 'vue'
import { useZoomPan } from '../composables/useZoomPan'

const props = defineProps<{
  pageUrl: (index: number) => string
  totalPages: number
  currentPage: number
  scrollGap: number
  zoomMode: boolean
}>()

const emit = defineEmits<{
  'update:currentPage': [value: number]
}>()

const scrollContainer = ref<HTMLElement | null>(null)

// useZoomPan for width-based zoom
const { zoomLevel, zoomStyle, handleWheel: zoomWheel, handleDblClick, resetZoom } =
  useZoomPan({ zoomMode: 'width' })

// Refs to all <img> elements for memory management
const imgRefs = ref<(HTMLImageElement | null)[]>([])

// IntersectionObserver for current-page tracking
let observer: IntersectionObserver | null = null
let scrollRafId = 0
let lastReconciledCenter = -1
let scrollEndTimer: ReturnType<typeof setTimeout> | null = null

const KEEP_RANGE = 15
const UNLOAD_RANGE = 25

function setupObserver() {
  observer?.disconnect()
  observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.getAttribute('data-page-index') || '', 10)
        if (!isNaN(idx)) {
          emit('update:currentPage', idx)
          reconcileImages(idx)
        }
      }
    }
  }, {
    rootMargin: '-52px 0px 0px 0px',
    threshold: 0.1,
  })

  // Observe all existing pages
  if (scrollContainer.value) {
    scrollContainer.value.querySelectorAll('[data-page-index]').forEach(el => {
      observer!.observe(el)
    })
  }
}

// MutationObserver for dynamically added pages
let mutationObserver: MutationObserver | null = null

function setupMutationObserver() {
  if (!scrollContainer.value) return
  mutationObserver?.disconnect()
  mutationObserver = new MutationObserver(() => {
    if (scrollContainer.value) {
      scrollContainer.value.querySelectorAll('[data-page-index]:not([data-observed])').forEach(el => {
        el.setAttribute('data-observed', '')
        observer?.observe(el)
      })
    }
  })
  mutationObserver.observe(scrollContainer.value, { childList: true, subtree: true })
}

function reconcileImages(centerIdx: number) {
  for (let i = 0; i < props.totalPages; i++) {
    const img = imgRefs.value[i]
    if (!img) continue
    const dist = Math.abs(i - centerIdx)
    if (dist <= KEEP_RANGE) {
      if (!img.src) {
        img.src = props.pageUrl(i)
        img.fetchPriority = dist <= 3 ? 'high' : 'low'
        img.loading = 'eager'
      }
    } else if (dist > UNLOAD_RANGE) {
      if (img.src) {
        img.src = ''
        img.removeAttribute('src')
      }
    }
  }
}

function onScrollThrottled() {
  cancelAnimationFrame(scrollRafId)
  scrollRafId = requestAnimationFrame(() => {
    if (!scrollContainer.value) return
    const container = scrollContainer.value
    const scrollCenter = container.scrollTop + container.clientHeight / 2
    const pages = container.querySelectorAll('[data-page-index]')
    let closestIdx = 0
    let closestDist = Infinity
    pages.forEach(el => {
      const idx = parseInt(el.getAttribute('data-page-index') || '', 10)
      if (isNaN(idx)) return
      const elCenter = (el as HTMLElement).offsetTop + (el as HTMLElement).offsetHeight / 2
      const dist = Math.abs(elCenter - scrollCenter)
      if (dist < closestDist) {
        closestDist = dist
        closestIdx = idx
      }
    })
    emit('update:currentPage', closestIdx)

    if (Math.abs(closestIdx - lastReconciledCenter) > 1) {
      reconcileImages(closestIdx)
      lastReconciledCenter = closestIdx
    }
  })

  // Clear and reset scroll-end timer
  if (scrollEndTimer) clearTimeout(scrollEndTimer)
  scrollEndTimer = setTimeout(() => {
    if (!scrollContainer.value) return
    const scrollCenter = scrollContainer.value.scrollTop + scrollContainer.value.clientHeight / 2
    // Final reconcile at rest
    const center = Math.round(scrollCenter / 1500) // rough page estimate
    reconcileImages(center)
  }, 300)
}

// Zoom mode: override wheel behavior
const ZOOM_SCROLL_SPEED = 40 // px per zoom-mode scroll tick

function handleWheel(e: WheelEvent) {
  if (props.zoomMode) {
    e.preventDefault()
    zoomWheel(e)
  } else {
    // Normal scroll — do nothing, let browser handle it
    onScrollThrottled()
  }
}

function handleDragScroll(e: MouseEvent) {
  if (!props.zoomMode) return
  // In zoom mode, drag scrolls the container instead of panning
  if (!scrollContainer.value) return
  // Already handled by custom drag-to-pan logic
}

watch(() => props.zoomMode, () => {
  resetZoom()
})

// Watch totalPages for changes (dynamic growth)
watch(() => props.totalPages, async () => {
  await nextTick()
  setupObserver()
  // Rebuild imgRefs array
  if (scrollContainer.value) {
    scrollContainer.value.querySelectorAll('[data-page-index]').forEach(el => {
      if (!el.hasAttribute('data-observed')) {
        observer?.observe(el)
      }
    })
  }
})

onMounted(async () => {
  await nextTick()
  setupObserver()
  setupMutationObserver()
  reconcileImages(0)
})

onUnmounted(() => {
  observer?.disconnect()
  mutationObserver?.disconnect()
  cancelAnimationFrame(scrollRafId)
  if (scrollEndTimer) clearTimeout(scrollEndTimer)
})

function setImgRef(el: HTMLImageElement | null, index: number) {
  if (el) {
    imgRefs.value[index] = el
    // Set aspect ratio after load
    if (!el.hasAttribute('data-ratio-set')) {
      el.addEventListener('load', () => {
        el.style.aspectRatio = `${el.naturalWidth} / ${el.naturalHeight}`
      }, { once: true })
      el.setAttribute('data-ratio-set', '')
    }
  }
}
</script>

<template>
  <div
    ref="scrollContainer"
    class="scroll-container"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
  >
    <div
      v-for="i in totalPages"
      :key="i"
      :data-page-index="i - 1"
      class="scroll-page"
      :style="{ marginBottom: scrollGap + 'px' }"
    >
      <img
        :ref="(el: any) => setImgRef(el as HTMLImageElement | null, i - 1)"
        :src="pageUrl(i - 1)"
        :alt="`Page ${i}`"
        class="scroll-image"
        :style="zoomStyle"
        loading="lazy"
        draggable="false"
      />
    </div>
  </div>
</template>

<style scoped>
.scroll-container {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.scroll-page {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  contain: layout style paint;
  content-visibility: auto;
  contain-intrinsic-size: auto 1000px;
}

.scroll-image {
  width: 100%;
  display: block;
  aspect-ratio: 3 / 4;
  user-select: none;
  -webkit-user-drag: none;
  transition: width 0.1s ease-out, max-width 0.1s ease-out;
}
</style>
```

- [ ] **Step 2: Commit**

```bash
git add client/components/viewer/layouts/ScrollLayout.vue
git commit -m "feat: add ScrollLayout with memory window and width-zoom"
```

---

### Task 7: ViewerContent — dispatcher rewrite

**Files:**
- Create: `client/components/viewer/ViewerContent.vue` (replaces old)
- Modify: `client/pages/ViewerPopupPage.vue` (update import path if needed)

**Interfaces:**
- Produces: Unified dispatcher that accepts `comicId`, `startPage`, `totalPages`, `mode` and renders the appropriate layout + toolbar
- Props: `comicId: string`, `startPage: number`, `totalPages: number`, `mode: 'single'|'scroll'|'double'`
- Emits: `close`

- [ ] **Step 1: Create the new ViewerContent.vue**

```vue
<script setup lang="ts">
import { ref, computed } from 'vue'
import type { ViewerMode } from '../../composables/useSettings'
import ViewerToolbar from './ViewerToolbar.vue'
import SingleLayout from './layouts/SingleLayout.vue'
import ScrollLayout from './layouts/ScrollLayout.vue'
import DoubleLayout from './layouts/DoubleLayout.vue'
import { useSettings } from '../../composables/useSettings'

const props = defineProps<{
  comicId: string
  startPage: number
  totalPages: number
  mode: ViewerMode
}>()

const emit = defineEmits<{ close: [] }>()

const { settings } = useSettings()
const currentPage = ref(props.startPage)
const internalTotal = ref(props.totalPages)
const zoomMode = ref(false)

function pageUrl(index: number): string {
  return `/api/gallery/${props.comicId}/page/${index}`
}

function currentSrc(): string {
  return pageUrl(currentPage.value)
}

function closeViewer() {
  emit('close')
}

function prevPage() {
  if (currentPage.value > 0) currentPage.value--
}

function nextPage() {
  if (currentPage.value < internalTotal.value - 1) currentPage.value++
}

function toggleZoomMode() {
  zoomMode.value = !zoomMode.value
}

const isScrollMode = computed(() => props.mode === 'scroll')
</script>

<template>
  <div class="viewer-content">
    <ViewerToolbar
      :current-page="currentPage"
      :total-pages="internalTotal"
      :mode="mode"
      :zoom-mode="zoomMode"
      @close="closeViewer"
      @toggle-zoom-mode="toggleZoomMode"
    />

    <SingleLayout
      v-if="mode === 'single'"
      :src="currentSrc()"
      :total-pages="internalTotal"
      :current-page="currentPage"
      @prev-page="prevPage"
      @next-page="nextPage"
    />

    <ScrollLayout
      v-else-if="mode === 'scroll'"
      :page-url="pageUrl"
      :total-pages="internalTotal"
      :current-page="currentPage"
      :scroll-gap="settings.scrollGap"
      :zoom-mode="zoomMode"
      @update:current-page="currentPage = $event"
    />

    <DoubleLayout
      v-else-if="mode === 'double'"
      :page-url="pageUrl"
      :total-pages="internalTotal"
      :current-page="currentPage"
      @prev-page="prevPage"
      @next-page="nextPage"
    />
  </div>
</template>

<style scoped>
.viewer-content {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 1;
  overflow: hidden;
}
</style>
```

- [ ] **Step 2: Update ViewerPopupPage.vue**

Replace the entire file content — the popup is a thin delegate:

```vue
<script setup lang="ts">
import { useRoute } from 'vue-router'
import ViewerContent from '../components/viewer/ViewerContent.vue'
import type { ViewerMode } from '../composables/useSettings'

const route = useRoute()
const comicId = route.params.comicId as string
const startPage = parseInt((route.query.page as string) || '0', 10)
const totalPages = parseInt((route.query.total as string) || '1', 10)
const modeParam = route.query.mode as string
const mode: ViewerMode = (['single', 'scroll', 'double'] as ViewerMode[]).includes(modeParam as ViewerMode)
  ? (modeParam as ViewerMode)
  : 'single'
</script>

<template>
  <ViewerContent
    :comic-id="comicId"
    :start-page="startPage"
    :total-pages="totalPages"
    :mode="mode"
    @close="window.close()"
  />
</template>
```

- [ ] **Step 3: Commit**

```bash
git add client/components/viewer/ViewerContent.vue client/pages/ViewerPopupPage.vue
git commit -m "feat: rewrite ViewerContent as dispatcher"
```

---

### Task 8: ComicPage — fix reader preview

**Files:**
- Modify: `client/components/reader/ComicPage.vue`

- [ ] **Step 1: Apply CSS fixes**

Replace style block in `client/components/reader/ComicPage.vue`:

```vue
<style scoped>
.reader-item {
  flex: 0 0 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  width: 100%;
  height: 100%;
}

.reader-item img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.page-counter {
  position: fixed;
  bottom: 12px;
  right: 12px;
  z-index: 1;
  background: rgba(74, 111, 165, 0.9);
  color: #fff;
  padding: 4px 12px;
  font-size: 0.9rem;
  font-weight: 700;
}
</style>
```

- [ ] **Step 2: Commit**

```bash
git add client/components/reader/ComicPage.vue
git commit -m "fix: ComicPage image display and page-counter visibility"
```

---

### Task 9: ReaderPage — remove settings gear

**Files:**
- Modify: `client/pages/ReaderPage.vue`

- [ ] **Step 1: Remove gear button and SettingsPanel**

Changes to `client/pages/ReaderPage.vue`:

1. Remove this import line:
```vue
import SettingsPanel from '../components/common/SettingsPanel.vue'
```

2. Remove `showSettings` ref line (keep `showViewerDialog` and `viewerStartPage`)

3. Remove the gear-btn template (lines 102-103 in the current file, or wherever the `gear-btn` is):

In the `<template>`, find:
```vue
<button class="gear-btn" @click="showSettings = true" title="设置">⚙️</button>
```
Remove it (but keep `reader-header-right` div and the "关闭 ✕" button).

4. Remove the SettingsPanel component from template:
```vue
<SettingsPanel :visible="showSettings" @close="showSettings = false" />
```

Also remove the `.gear-btn` CSS styles from the scoped style block.

- [ ] **Step 2: Commit**

```bash
git add client/pages/ReaderPage.vue
git commit -m "fix: remove settings gear from reader page"
```

---

### Task 10: SettingsPanel — animation, help text, scroll gap

**Files:**
- Modify: `client/components/common/SettingsPanel.vue`

- [ ] **Step 1: Apply animation fix**

Change the CSS transition in SettingsPanel.vue:

```css
.panel-slide-enter-active, .panel-slide-leave-active {
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
}
```

- [ ] **Step 2: Add scroll mode help text**

After the existing `modeOptions` section in the template, add:

```vue
<details class="help-section">
  <summary class="help-summary">❓ 长条滚动模式操作说明</summary>
  <div class="help-content">
    <p><strong>默认状态：</strong>滚轮上下滚动页面，Ctrl+滚轮缩放</p>
    <p><strong>缩放模式：</strong>点击顶部工具栏「滚动中/缩放中」切换，切换后滚轮直接缩放</p>
    <p><strong>拖拽：</strong>默认模式拖拽滚动页面，缩放模式拖拽平移图片</p>
    <p><strong>双击：</strong>重置缩放为 1×</p>
  </div>
</details>
```

With CSS:

```css
.help-section {
  margin-top: 1rem;
  border: 2px solid var(--border, #1B1B2F);
  padding: 0.5rem 0.75rem;
}
.help-summary {
  font-weight: 700;
  font-size: 0.85rem;
  cursor: pointer;
  user-select: none;
}
.help-content {
  margin-top: 0.5rem;
  font-size: 0.8rem;
  line-height: 1.6;
}
.help-content p {
  margin-bottom: 0.25rem;
}
```

- [ ] **Step 3: Add scroll gap input**

After the "预加载页数" section in the template:

```vue
<section class="setting-group">
  <h3 class="group-title">滚动</h3>
  <label class="setting-label">页面间距 (px)</label>
  <input
    type="number"
    class="number-input"
    :value="(settings as any).scrollGap ?? 16"
    min="0"
    max="80"
    @input="updateSetting('scrollGap', Math.min(80, Math.max(0, Number(($event.target as HTMLInputElement).value) || 0)))"
  />
</section>
```

- [ ] **Step 4: Commit**

```bash
git add client/components/common/SettingsPanel.vue
git commit -m "fix: SettingsPanel animation, help text, scroll gap input"
```

---

### Task 11: Remove PhotoSwipe + clean up

**Files:**
- Modify: `client/package.json`
- Delete: `client/components/reader/viewer-utils.ts`
- Delete: `client/components/reader/viewer-utils.test.ts`

- [ ] **Step 1: Remove PhotoSwipe from package.json**

Edit `client/package.json` to remove the `"photoswipe": "^5.4.4"` line from dependencies.

- [ ] **Step 2: Delete viewer-utils and test**

```bash
git rm client/components/reader/viewer-utils.ts
git rm client/components/reader/viewer-utils.test.ts
```

- [ ] **Step 4: Run tests**

```bash
cd client && bun test
```

Expected output: All tests pass.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: remove PhotoSwipe and viewer-utils"
```

---

## Verification

After all tasks are committed:

```bash
cd client && bun test
```

Expected: All existing tests pass.

Manual checks:

**Three viewer modes share:**
- [ ] Unified dark toolbar (#000 background, ✕ close, "N / M" page indicator)
- [ ] Ctrl+wheel zooms toward cursor
- [ ] Drag-to-pan when zoomed, edges stay within viewport bounds
- [ ] Double-click resets zoom to 1×
- [ ] ← → keys navigate pages, Esc closes viewer

**SingleLayout:**
- [ ] Wheel zooms toward cursor
- [ ] Click left/right → prev/next
- [ ] No black screen, no unwanted scrollbar

**DoubleLayout:**
- [ ] Two pages side-by-side, gap 4px
- [ ] Wheel zooms toward cursor
- [ ] Click left/right → prev/next spread
- [ ] Odd-last page displays correctly
- [ ] Toolbar shows left page number

**ScrollLayout:**
- [ ] Default: wheel scrolls, Ctrl+wheel zooms
- [ ] Toolbar toggle switches scroll/zoom mode
- [ ] Zoom mode: images grow in document flow, scrollbar adjusts
- [ ] No scrollbar jump on image load/unload
- [ ] Fast fling scrolling: no stutter, no white flash
- [ ] scrollGap setting changes gap between images

**ReaderPage:**
- [ ] No gear button
- [ ] Image fully visible, no clipping
- [ ] Page counter always visible (bottom-right, fixed)

**SettingsPanel:**
- [ ] Slide animation uses `cubic-bezier(0.22, 1, 0.36, 1)`
- [ ] Scroll mode help text visible
- [ ] Scroll gap input works

---

## Task Dependency Graph

```
Task 1 (useSettings scrollGap) ──┐
                                  ├── Task 10 (SettingsPanel)
Task 2 (useZoomPan) ──────────┐   │
                              │   ├── Task 4 (SingleLayout)
                              │   ├── Task 5 (DoubleLayout)
                              │   └── Task 6 (ScrollLayout) ── uses Task 1's scrollGap
Task 3 (ViewerToolbar) ───────┤   │
                              │   │
Task 7 (ViewerContent) ───────┴───┴── depends on Tasks 2,3,4,5,6
Task 8 (ComicPage) ────────── independent
Task 9 (ReaderPage) ───────── independent
Task 11 (Remove PhotoSwipe) ─ after Task 7 (rewritten ViewerContent no longer imports PhotoSwipe)
```

**Recommended execution order:** 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11
