# Reader & Viewer Unified Design

Date: 2026-07-25

> **For agentic workers:** After this spec is approved, invoke `writing-plans` to create an implementation plan, then use `subagent-driven-development` to execute task-by-task.

**Goal:** Unify three viewer modes (single/scroll/double) under a shared UI and interaction system, fix display and performance bugs, clean up ReaderPage.

**Architecture:** Remove PhotoSwipe dependency; build a single `ViewerContent` dispatcher that shares `useZoomPan` composable and `ViewerToolbar` across three layout components. Scroll mode renders all pages in DOM with `content-visibility` and manages image memory via a windowing system.

**Tech Stack:** Vue 3 + TypeScript + CSS containment + IntersectionObserver + ResizeObserver

---

## 1. Bug List

| # | Bug | Scope |
|---|-----|-------|
| 1 | Reader page settings gear → remove | ReaderPage.vue |
| 2 | Scroll mode: lag, no zoom, no keyboard, scrollbar jump | ViewerContent, ScrollLayout |
| 3 | Reader preview image clipped (top/bottom) | ComicPage.vue |
| 4 | Viewer mode lack unified toolbar, page indicator | All viewer layouts |
| 5 | Zoom only available in single mode | All non-single modes |
| 6 | Zoom animation not smooth | useZoomPan composable |
| 7 | Double page display issues | DoubleLayout |
| 8 | Settings sidebar animation doesn't match design system | SettingsPanel.vue |

---

## 2. File Structure

```
client/components/viewer/
├── ViewerContent.vue           ← Dispatcher — mode routing, image loading, currentPage
├── ViewerToolbar.vue           ← Unified toolbar for all modes
├── composables/
│   └── useZoomPan.ts           ← Shared zoom/pan/drag logic
└── layouts/
    ├── SingleLayout.vue        ← Single page, left/right click navigation
    ├── ScrollLayout.vue        ← Scroll page, vertical continuous layout
    └── DoubleLayout.vue        ← Two-page spread, left/right click navigation
```

### Modified files

| File | Change |
|------|--------|
| `client/pages/ReaderPage.vue` | Remove `gear-btn` and `SettingsPanel` usage |
| `client/pages/ViewerPopupPage.vue` | Thin delegate — no substantive change |
| `client/components/viewer/ViewerContent.vue` | Rewrite: remove PhotoSwipe, dispatch to layouts |
| `client/components/viewer/ViewerToolbar.vue` | **New** — unified dark toolbar for all modes |
| `client/components/viewer/composables/useZoomPan.ts` | **New** — zoom/pan with cursor-origin, drag clamping |
| `client/components/viewer/layouts/SingleLayout.vue` | **New** |
| `client/components/viewer/layouts/ScrollLayout.vue` | **New** |
| `client/components/viewer/layouts/DoubleLayout.vue` | **New** |
| `client/components/reader/ComicPage.vue` | Fix image clipping, page-counter positioning |
| `client/components/common/SettingsPanel.vue` | Fix animation curve; add scroll mode help text |
| `client/composables/useSettings.ts` | Add `scrollGap` setting (default 16px) |

### Deleted

- Remove `photoSwipe` npm dependency
- Remove old `ViewerContent.vue`

---

## 3. Shared Interaction Model

All three modes share the same interaction foundation. Scroll mode differs in its default wheel behavior.

### Global rules (apply to all modes)

| Behavior | Implementation |
|----------|---------------|
| Background | `#000` (pure black) for all modes |
| Toolbar | Same `ViewerToolbar.vue` — close (✕), page indicator (N / M) |
| Ctrl+Wheel zoom | Zoom in/out on cursor position |
| Drag to pan | Enabled when zoom > 1×, mouse drag moves image. Clamped to viewport bounds. |
| Double click | Reset zoom to 1×, center image |
| Keyboard ← → | Previous/next page (or spread in double mode) |
| Keyboard Esc | Close viewer |

### Per-mode wheel & navigation

| Mode | Default wheel | Click nav | Drag |
|------|---------------|-----------|------|
| Single | Zoom | Click left/right half → prev/next page | Pan when zoomed |
| Double | Zoom | Click left/right half → prev/next **spread** | Pan when zoomed |
| Scroll | **Scroll page** (default) | No click nav | Scroll page (scroll mode) / Pan (zoom mode) |

### Scroll mode dual state

Toolbar toggle button:

| State | Wheel | Ctrl+Wheel | Drag |
|-------|-------|------------|------|
| **Scroll mode** (default) | Page scroll | Zoom images | Scroll page |
| **Zoom mode** | Zoom images | Zoom images | Pan image |

State switch resets zoom to 1× and re-centers all images.

---

## 4. Zoom System (useZoomPan)

### Cursor-position zoom (not center zoom)

All modes zoom toward the cursor position, matching PhotoSwipe behavior.

**Single/Double mode:** `transform-origin` is set dynamically to the cursor's relative position inside the image wrapper. On each wheel event, calculate:

```
transform-origin = (cursorX - wrapperLeft) / wrapperWidth * 100%,
                   (cursorY - wrapperTop) / wrapperHeight * 100%
```

Zoom via `transform: scale(n)` on the image wrapper. The `transform-origin` is **not updated during drag** — it's set at the moment of zooming.

When zooming via keyboard (Ctrl+= / Ctrl+-), or when no mouse position is available, fall back to `center center`.

**Scroll mode:** Cannot use `transform: scale()` — CSS transform does not change document flow, so scaled images would overflow their containers and scrollbar length would remain unchanged.

Instead, scroll mode zoom changes image `width` (or `max-width`) as a percentage of the scroll container:

```
zoomedWidth = baseWidth * zoomLevel
```

This actually changes the image's layout dimensions → scrollbar adjusts naturally. Each image scales independently but all scale to the same `zoomLevel` factor.

### Pinch-to-zoom (touch)

Detect via `touchstart` / `touchmove` / `touchend` distance delta. Two-finger gesture maps to same zoom range. Pinch center becomes the zoom origin.

### Zoom range & animation

- Range: [0.5, 5]
- CSS transition: `transition: transform 0.1s ease-out` (fast, responsive)
- For scroll mode width-zoom: `transition: width 0.1s ease-out, max-width 0.1s ease-out`

### Pan boundary clamping

When zoom > 1×, drag offset must be clamped so the image never fully leaves the viewport:

```
// Image fills viewport when zoom=1. At zoom=N, the overflow is (N-1) × viewportSize on each axis.
const maxPanX = Math.max(0, (imageWidth * zoomLevel - viewportWidth) / 2)
const maxPanY = Math.max(0, (imageHeight * zoomLevel - viewportHeight) / 2)

panOffset.x = clamp(panOffset.x, -maxPanX, maxPanX)
panOffset.y = clamp(panOffset.y, -maxPanY, maxPanY)
```

The image edges always stay within the viewport boundary when fully panned to an edge.

---

## 5. Scroll Mode Performance

### DOM strategy: Full DOM, no v-if clip

- Render all pages in DOM from the start (including dynamically added pages — see §5.4)
- Each `.scroll-page`: `contain: layout style paint; content-visibility: auto; contain-intrinsic-size: auto 1000px;`
- Browser handles off-screen rendering — no manual DOM removal
- **Why:** 300 pages × 1 KB DOM = 300 KB DOM. The bottleneck is image memory, not DOM node count.

### Image memory window

```typescript
const KEEP_RANGE = 15    // pages within this range: image src loaded
const UNLOAD_RANGE = 25  // pages beyond this range: src cleared
```

Reconciliation runs on scroll (throttled). For each page:

```typescript
function reconcileImages(centerIdx: number) {
  for (let i = 0; i < totalPages.value; i++) {
    const dist = Math.abs(i - centerIdx)
    if (dist <= KEEP_RANGE) {
      if (!pageRefs[i]?.src) {
        pageRefs[i].src = pageUrl(i)     // set src to load
        pageRefs[i].fetchPriority = dist <= 3 ? 'high' : 'low'
      }
    } else if (dist > UNLOAD_RANGE) {
      if (pageRefs[i]?.src) {
        pageRefs[i].src = ''             // clear src, keep <img> element
      }
    }
  }
}
```

- **Unload by clearing `src`**, not removing `<img>` from DOM
- Cleared `<img>` retains its placeholder box dimensions → scrollbar stays stable

### Scroll inertia optimization

Full `reconcileImages` scan (O(n) over totalPages) should NOT run on every scroll frame during fast fling scrolling:

```typescript
let scrollRafId = 0
let lastReconciledCenter = -1

function onScrollThrottled() {
  cancelAnimationFrame(scrollRafId)
  scrollRafId = requestAnimationFrame(() => {
    const center = getCurrentCenterPage()
    if (Math.abs(center - lastReconciledCenter) > 1) {
      reconcileImages(center)
      lastReconciledCenter = center
    }
  })
}
```

During fast scroll, reconcile skips consecutive frames where center hasn't moved more than 1 page. On scroll end (no new events for 300ms), run one final reconcile to catch up.

### Placeholder sizing

After an image loads successfully, read its natural aspect ratio and set it as inline style:

```css
.scroll-page img {
  width: 100%;
  aspect-ratio: 3 / 4;        /* fallback — prevents scrollbar jump before load */
  display: block;
}
```

After load in JavaScript:

```typescript
img.onload = () => {
  img.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`
}
```

No `attr()` usage — direct inline style guarantees cross-browser support.

### Image decode priority

| Range from center | Action |
|-------------------|--------|
| 0–3 | Loaded, `fetchPriority="high"`, image decoding completes before display |
| 4–15 | Loaded, `fetchPriority="low"`, lazy decode |
| 16–25 | Preloaded (fetch started) but decode deferred |
| 26+ | src cleared (memory freed) |

Also use native `loading="lazy"` on all scroll images as browser-level backstop — it won't fire for in-range images since they're already hydrated.

### Dynamic page growth

Backend decrypts pages lazily (stream decryption). The `totalPages` value and page list grow over time.

- `ViewerContent` exposes `totalPages` as a reactive ref, not a static prop
- When `totalPages` increments: new `<div class="scroll-page">` is appended to the scroll container
- New `<img>` must be registered with IntersectionObserver via `observe()` for current-page tracking
- Image memory reconciliation naturally extends to the new range since the loop goes to `totalPages.value`
- Scrollbar height grows naturally — each new page has `contain-intrinsic-size` giving it a placeholder height before load
- Toolbar `totalPages` display is bound to `totalPages` ref → updates reactively

```
ViewerContent (reactive totalPages)
    ↓
ScrollLayout receives totalPages via props
    ↓
v-for i in totalPages → renders all pages
    ↓
IntersectionObserver re-observes new pages via MutationObserver on scroll-container
```

---

## 6. Double Mode Page Counting Convention

Rule: **`currentPage` is always a single-page index (0-based).**

- Spread 0: pages [0, 1]
- Spread 1: pages [2, 3]
- Spread N: pages [2N, 2N+1]

**Cover page (page 0) is NOT treated specially.** Page 0 occupies the left half of the first spread; page 1 occupies the right half. This avoids special-case logic for "is it a cover?" — let the user decide how their comic is structured.

If totalPages is odd, the last spread contains only one page:

```
pages: [0, 1, 2, 3, 4]
spreads: [[0,1], [2,3], [4]]
```

Toolbar shows currentPage+1 as the displayed page number. When viewing spread [2,3], the toolbar shows "3 / 5" (or we could show "3-4 / 5"). **Decision: show the left page number** — "3 / 5" for clarity. Displayed page always matches the active currentPage.

If the user clicks the right half of spread [2,3], `currentPage` moves to 4 (single-page index of the next spread's first page).

---

## 7. Toolbar Design

```vue
<ViewerToolbar
  :current-page="currentPage"
  :total-pages="totalPages"
  :mode="'scroll'"                // 'single' | 'scroll' | 'double'
  :zoom-mode="false"              // only used when mode='scroll'
  @close="emit('close')"
  @toggle-zoom-mode="toggleZoomMode"
/>
```

### Visual style

```
┌──────────────────────────────────────────────────────────────┐   ← top: 0
│ [ ✕ ]                   3 / 32                   [ 滚动中 ]  │   ← height: 52px
└──────────────────────────────────────────────────────────────┘
```

- Fixed top, z-index 9999, height: 52px
- Background: `#000`, text: `#fff`
- Border-bottom: `2px solid #333`
- Neo-brutalist buttons: border `2px solid #555`, hover = white bg, black text

### Content inset

The toolbar is fixed and overlays the top of the viewer. Each layout must inset its content to avoid occlusion:

- SingleLayout: image wrapper has `padding-top: 52px; box-sizing: border-box`
- DoubleLayout: spread container has `padding-top: 52px; box-sizing: border-box`
- ScrollLayout: scroll container has `padding-top: 52px; box-sizing: border-box`
- IntersectionObserver `rootMargin` for ScrollLayout: `"-52px 0px 0px 0px"` — so the page detection aligns with the visible area below the toolbar

### Toggle button

Only visible when `mode === 'scroll'`:
- Default label: `滚动中` (icon: mouse wheel glyph or text)
- Zoom mode label: `缩放中`
- Click toggles `zoomMode`

---

## 8. Layout Details

### SingleLayout

- One `<img>` centered in viewport
- Click left 50% → prev, right 50% → next
- Wheel → zoom (unless in a viewer context where it's always zoom)
- Zoom: `transform: scale(zoomLevel)` with dynamic `transform-origin` set to cursor position
- Pan: drag image when zoomed; clamped to viewport bounds

### DoubleLayout

- Two `<img>` side by side, each fills half the viewport with 4px gap
- Both wrapped in a single container for unified zoom/pan
- Click left 50% of *entire spread* → prev spread; right 50% → next spread
- Wheel → zoom (same as single mode)
- Zoom: `transform: scale(zoomLevel)` on the spread container; `transform-origin` set cursor position

### ScrollLayout

- Vertical stack of `<img>`, each at `width: 100%; max-width: 900px; margin: 0 auto`
- Gap between pages: `scrollGap` setting from `useSettings` (default 16px)
- Wheel → scroll (default) / zoom (zoom mode toggle)
- IntersectionObserver tracks current page for toolbar display
- Image memory window as described in §5
- When toolbar toggle is "zoom mode": scroll wheel now zooms instead of scrolling; drag moves the current page contents (not the document); user can still scroll via drag-bar or Shift+wheel

---

## 9. Reader Preview Fix (Bug 3)

### Problem

`ComicPage.vue`: `max-height: 85vh` clips tall vertical images. `.page-counter` uses `position: absolute; bottom: 12px; right: 12px` inside `.reader-item` — the item is clipped by `overflow: hidden` on the container.

### Fix

```css
.reader-content {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  min-height: 0;
}
.reader-item {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}
.reader-item img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.page-counter {
  position: fixed;              /* escape any overflow clip */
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

---

## 10. Settings Panel

### Animation fix

```css
.panel-slide-enter-active, .panel-slide-leave-active {
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  /* matches --ease-out-expo from main.css */
}
```

### Scroll mode help text

Add to `SettingsPanel.vue` — a `details` / `summary` expandable section:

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

### New setting: scroll gap

Add `scrollGap: number` to `Settings` type in `useSettings.ts`:

```typescript
type Settings = {
  viewerMode: ViewerMode
  viewerOpenAs: ViewerOpenAs
  preloadPages: number
  scrollGap: number            // NEW — pixels between pages in scroll mode
}
const defaults: Settings = {
  viewerMode: 'single',
  viewerOpenAs: 'popup',
  preloadPages: 2,
  scrollGap: 16,
}
```

Display in settings panel as a number input with label "滚动页面间距(px)":

```vue
<label class="setting-label">滚动页面间距 (px)</label>
<input
  type="number"
  class="number-input"
  :value="settings.scrollGap"
  min="0"
  max="80"
  @input="updateSetting('scrollGap', Math.min(80, Math.max(0, Number(...))))"
/>
```

---

## 11. Reader Page — Remove Settings Button

Remove from `ReaderPage.vue`:
- Remove `gear-btn` `<button>` element
- Remove `showSettings` ref
- Remove `SettingsPanel` component import and usage
- Keep `useSettings()` import — reader still reads settings for viewer mode and open-as

---

## 12. Verification

```bash
bun test           # all tests pass
bun lint           # clean
ls tmp/            # no leftover test files
```

### Manual checklist

**Three viewer modes share:**
- [ ] Unified dark toolbar (background #000, close button, page indicator "N / M")
- [ ] Ctrl+wheel zooms toward cursor position
- [ ] Drag-to-pan when zoomed, edges stay within viewport bounds
- [ ] Double-click resets zoom to 1×
- [ ] ← → keys navigate pages, Esc closes viewer

**SingleLayout:**
- [ ] Wheel zooms toward cursor
- [ ] Click left/right → prev/next page
- [ ] No black screen, no unwanted scrollbar

**DoubleLayout:**
- [ ] Two pages side by side with gap
- [ ] Wheel zooms toward cursor
- [ ] Click left/right → prev/next *spread*
- [ ] Odd-last page displays correctly as single
- [ ] currentPage is single-page index; toolbar shows left page number

**ScrollLayout:**
- [ ] Default: wheel scrolls, Ctrl+wheel zooms
- [ ] Toolbar toggle switches between scroll mode and zoom mode
- [ ] Zoom mode: wheel zooms (images grow in document flow, scrollbar adjusts)
- [ ] Scrollbar does NOT jump during image loading/unloading
- [ ] Fast fling scrolling: no stutter, no white flash, reconcile throttled
- [ ] 300-page test: memory stable (DevTools Memory, 30s continuous scroll)
- [ ] Dynamic page growth: pages added mid-scroll, scrollbar adjusts, IntersectionObserver picks up new pages
- [ ] `scrollGap` setting applies correctly

**ReaderPage:**
- [ ] No gear button, no settings panel
- [ ] Image fully visible, no clipping
- [ ] Page counter always visible (fixed positioning)

**SettingsPanel:**
- [ ] Slide animation uses `cubic-bezier(0.22, 1, 0.36, 1)` curve (sharp ease-out)
- [ ] Scroll mode help text visible and readable
- [ ] Scroll gap input works

**Zoom/pan edge cases:**
- [ ] Zoom to 5×, pan to edge → image edge stays at viewport boundary
- [ ] Zoom to 0.5× → image fits within viewport, no extra pan area
- [ ] Rapid wheel zoom: transitions smooth, no flicker
- [ ] Double-click resets zoom from any level
