# Reader & Settings Bugfix Design

Date: 2026-07-25

## Bug List

Seven bugs found in the `feat/reader-settings-module` branch requiring fixes.

## Global Change: Accent Color

| Token | Old | New |
|---|---|---|
| `--accent` | `#4A6FA5` (blue) | `#2D6A4F` (green) |
| `--accent-hover` | `#3D5E8C` | `#1B4332` |
| `--accent-muted` | `#E4EAF2` | `#D8F3DC` |

Update in `client/assets/styles/main.css` + all component scoped fallbacks.

---

## Bug 1: gear-btn style mismatch

### Problem
Gallery page gear button uses plain `background: none; border: 2px;` with no shadow, no hover effect — doesn't match the neo-brutalist design system.

### Fix
Style `.gear-btn` to match the existing `.btn` class:
- `box-shadow: var(--shadow)`
- Hover: accent blue background, white text
- Active: `transform: translate(4px, 4px)` (sink effect)

CSS variables already defined in `main.css`; just apply the same pattern.

**File:** `client/pages/GalleryPage.vue`

---

## Bug 2: Settings overlay slide animation wrong

### Problem
`<Transition name="panel-slide">` wraps `.settings-overlay`. The `translateX(100%)` transition moves the **entire overlay** (including the black semi-transparent background) from right to left instead of only sliding the panel.

### Fix
Split transitions: overlay fades in/out, panel slides from right.

```vue
<Transition name="overlay-fade">
  <div v-if="visible" class="settings-overlay" @click.self="emit('close')">
    <Transition name="panel-slide">
      <div class="settings-panel">...</div>
    </Transition>
  </div>
</Transition>
```

CSS:
```css
.overlay-fade-enter-active, .overlay-fade-leave-active { transition: opacity 0.15s; }
.overlay-fade-enter-from, .overlay-fade-leave-to { opacity: 0; }

.panel-slide-enter-active, .panel-slide-leave-active { transition: transform 0.2s; }
.panel-slide-enter-from, .panel-slide-leave-to { transform: translateX(100%); }
```

**File:** `client/components/common/SettingsPanel.vue`

---

## Bug 3: Scroll mode performance

### Problem
Scroll mode uses `requestAnimationFrame` handler that calls `querySelectorAll('[data-page-index]')` on every scroll frame. This triggers forced layout reads (`offsetTop`, `offsetHeight`) per page, causing layout thrashing. With large comic images this causes visible lag.

### Fix: Virtual scrolling + CSS optimization

**DOM culling:** Only keep visible pages + buffer ~5 pages in DOM. Pages outside buffer are removed and re-created on scroll. Driven by `IntersectionObserver` with `rootMargin: '600px'`.

**CSS containment:** Each scroll-page gets:
```css
contain: layout style paint;
content-visibility: auto;
```

This tells the browser to skip rendering work for off-screen elements.

**GPU compositing:** Scroll container gets `will-change: transform` to promote its own compositor layer.

**Remove RAF scroll tracking** — replace with IntersectionObserver-based current page detection:
```typescript
// Use observe with threshold 0.3 on each image
// When an image is 30% visible, consider it the "current page" for toolbar display
observer = new IntersectionObserver(callback, { threshold: 0.3 })
```

**Files:**
- `client/components/viewer/ViewerContent.vue`

---

## Bug 4: Settings changes lag

### Problem
`updateSetting` does `JSON.stringify` + `localStorage.setItem` synchronously on every call. Rapid consecutive clicks (e.g., cycling through mode buttons) cause multiple synchronous I/O writes that block the UI thread.

### Fix: throttle + rAF batch merge

```typescript
let pendingSave: Settings | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

function schedulePersist(s: Settings) {
  pendingSave = s
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    if (pendingSave) localStorage.setItem(STORAGE_KEY, JSON.stringify(pendingSave))
    pendingSave = null
    saveTimer = null
  }, 150) // throttle: at most every 150ms
}

function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  state[key] = value  // reactive — immediate UI update
  schedulePersist({ ...state })
}
```

Reactive state updates are instant (no lag). localStorage write is throttled to max 1 write per 150ms.

**File:** `client/composables/useSettings.ts`

---

## Bug 5: Scroll/double modes lack zoom/pan

### Problem
Single mode (PhotoSwipe) supports `wheelToZoom`, pinch-to-zoom, and drag pan. Scroll and double modes render static images only.

### Fix
Add zoom support to scroll and double modes:
- **Ctrl + wheel**: Zoom in/out with CSS `transform: scale(n)`, origin at cursor position
- **Pinch gesture**: Touch event pinch-to-zoom (same as PhotoSwipe behavior)
- **Pan while zoomed**: Click-drag to pan the zoomed image
- Reset zoom on double-click

```typescript
const zoomLevel = ref(1)
const panOffset = ref({ x: 0, y: 0 })

function handleWheel(e: WheelEvent) {
  if (!e.ctrlKey) return
  e.preventDefault()
  const delta = e.deltaY < 0 ? 0.1 : -0.1
  zoomLevel.value = Math.max(0.5, Math.min(5, zoomLevel.value + delta))
}
```

**File:** `client/components/viewer/ViewerContent.vue`

---

## Bug 6: Single viewer black screen + scrollbar

### Problem
PhotoSwipe initialization has a visible delay. During this delay, `.viewer-content` (black background, `position: fixed`) is the only visible element — user sees a black screen. When PhotoSwipe fails to init, the toolbar + empty black container remains with an overflow causing a scrollbar.

### Fix
- Add loading overlay during PhotoSwipe init (`<div v-if="photoSwipeLoading">加载中...</div>`)
- Hide `.viewer-content` black when PhotoSwipe active (PhotoSwipe owns the backdrop)
- Ensure single-view container doesn't overflow

**File:** `client/components/viewer/ViewerContent.vue`

---

## Bug 7: Dev server survives terminal close

### Problem
On Windows, `pnpm run dev` → `bun run --parallel dev:server dev:client` creates child processes. When the terminal window is closed, Windows does not automatically terminate the child process tree — the Vite and Hono servers keep running.

### Fix: trap-based wrapper script

Create `scripts/dev.sh`:
```bash
#!/bin/bash
# scripts/dev.sh — dev server wrapper with auto-cleanup
cleanup() {
  echo "Shutting down dev servers..."
  kill $(jobs -p) 2>/dev/null
  wait 2>/dev/null
  echo "Done."
}
trap cleanup EXIT INT TERM

echo "Starting dev servers..."
bun run --parallel dev:server dev:client
```

Update `package.json`:
```json
"dev": "bash scripts/dev.sh"
```

In Git Bash, closing the terminal window sends SIGHUP to the shell, which triggers the `EXIT` trap → cleanup kills the bun child processes.

**Files:**
- Create: `scripts/dev.sh`
- Modify: `package.json` (dev script)
- Add `scripts/` to git tracking (create `scripts/.gitkeep` if needed)

---

## Files to Modify / Create

| Action | File | Bug |
|--------|------|-----|
| Modify | `client/pages/GalleryPage.vue` | 1 |
| Modify | `client/components/common/SettingsPanel.vue` | 2 |
| Modify | `client/components/viewer/ViewerContent.vue` | 3, 5, 6 |
| Modify | `client/composables/useSettings.ts` | 4 |
| Create | `scripts/dev.sh` | 7 |
| Modify | `package.json` | 7 |

## Verification

- `bun test` — all tests pass (144/145, 1 pre-existing failure)
- Manual: gear button matches neo-brutalist style (shadow, hover, active)
- Manual: settings overlay fades in, panel slides from right, no weird animation
- Manual: scroll mode scrolling is smooth (60fps with large images)
- Manual: rapid setting clicks don't cause visible lag
- Manual: scroll mode Ctrl+wheel zooms at cursor position
- Manual: single mode shows "加载中..." before PhotoSwipe, no black screen
- Manual: close terminal → `curl http://localhost:3000` fails (server stopped)
- `ls tmp/` — no leftover test files
