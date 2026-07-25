# Reader & Settings Bugfix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 7 bugs in the reader and settings module (styling, animation, performance, zoom, process management).

**Architecture:** Independent per-file fixes — accent color in CSS, gear-btn style in gallery page, overlay animation in settings panel, throttle in composable, virtual scrolling + zoom in viewer, dev script for process cleanup.

**Tech Stack:** Vue 3 + TypeScript + CSS custom properties + bash

## Global Constraints

- Accent color changes: `--accent: #2D6A4F`, `--accent-hover: #1B4332`, `--accent-muted: #D8F3DC`
- All existing tests must pass (144/145, 1 pre-existing failure)
- No new npm packages
- `bun test` run after each task

---

### Task 1: Change accent color blue → green

**Files:**
- Modify: `client/assets/styles/main.css` — lines 7-9

**Interfaces:**
- Consumes: none
- Produces: updated CSS custom properties with green accent palette

- [ ] **Step 1: Update --accent variables in main.css**

Replace lines 7-9 in `client/assets/styles/main.css`:

```css
--accent: #2D6A4F;
--accent-hover: #1B4332;
--accent-muted: #D8F3DC;
```

- [ ] **Step 2: Update fallback values in component scoped styles**

Search all `.vue` files for `var(--accent,` or `var(--accent, #4a6fa5)` — replace the fallback hex with `#2D6A4F`.

In `client/pages/ReaderPage.vue` — `var(--accent, #4a6fa5)` → `var(--accent, #2D6A4F)`
In `client/components/common/ConfirmDialog.vue` — similar fallback
In any other `.vue` file with `#4a6fa5` fallback

Also update `var(--accent-hover, #3D5E8C)` → `var(--accent-hover, #1B4332)` if present.

- [ ] **Step 3: Verify**

```bash
bun test
```
Expected: 144 pass, 1 pre-existing fail

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "style: change accent color from blue to green (#4A6FA5 → #2D6A4F)"
```

---

### Task 2: Fix gear-btn style (Bug 1)

**Files:**
- Modify: `client/pages/GalleryPage.vue`

- [ ] **Step 1: Update gear-btn CSS**

Replace existing `.gear-btn` and `.gear-btn:hover` with:

```css
.gear-btn {
  background: none;
  border: 2px solid var(--border);
  font-size: 1.2rem;
  padding: 4px 12px;
  cursor: pointer;
  margin-left: auto;
  box-shadow: var(--shadow);
  transition: background 0.12s, box-shadow 0.12s, transform 0.12s, color 0.12s;
}
.gear-btn:hover {
  background: var(--accent);
  color: #fff;
  box-shadow: none;
}
.gear-btn:active {
  box-shadow: none;
  transform: translate(4px, 4px);
}
```

- [ ] **Step 2: Verify**

```bash
bun test
```

- [ ] **Step 3: Commit**

```bash
git add client/pages/GalleryPage.vue && git commit -m "fix: gear-btn style matches neo-brutalist design system"
```

---

### Task 3: Fix settings overlay animation (Bug 2)

**Files:**
- Modify: `client/components/common/SettingsPanel.vue`

- [ ] **Step 1: Restructure template with nested transitions**

Current template wraps the entire overlay in one Transition. Replace with:

```vue
<Transition name="overlay-fade">
  <div v-if="visible" class="settings-overlay" @click.self="emit('close')">
    <Transition name="panel-slide">
      <div class="settings-panel">
        <div class="panel-header">
          <span class="panel-title">⚙️ 设置</span>
          <button class="close-btn" @click="emit('close')">✕</button>
        </div>
        <div class="panel-body">
          <section class="setting-group">
            <h3 class="group-title">阅读模式</h3>
            <label class="setting-label">大图阅读模式</label>
            <div class="option-row">
              <button v-for="opt in modeOptions" :key="opt.value"
                class="option-btn" :class="{ active: settings.viewerMode === opt.value }"
                @click="updateSetting('viewerMode', opt.value)">{{ opt.label }}</button>
            </div>
            <label class="setting-label">打开方式</label>
            <div class="option-row">
              <button v-for="opt in openAsOptions" :key="opt.value"
                class="option-btn" :class="{ active: settings.viewerOpenAs === opt.value }"
                @click="updateSetting('viewerOpenAs', opt.value)">{{ opt.label }}</button>
            </div>
          </section>
          <section class="setting-group">
            <h3 class="group-title">预加载</h3>
            <label class="setting-label">预加载页数 (0-10)</label>
            <input type="number" class="number-input" :value="settings.preloadPages"
              min="0" max="10"
              @input="updateSetting('preloadPages', Math.min(10, Math.max(0, Number(($event.target as HTMLInputElement).value) || 0)))" />
          </section>
        </div>
      </div>
    </Transition>
  </div>
</Transition>
```

- [ ] **Step 2: Update CSS**

Replace the transition styles at the bottom:

```css
.overlay-fade-enter-active, .overlay-fade-leave-active {
  transition: opacity 0.15s;
}
.overlay-fade-enter-from, .overlay-fade-leave-to {
  opacity: 0;
}

.panel-slide-enter-active, .panel-slide-leave-active {
  transition: transform 0.2s;
}
.panel-slide-enter-from, .panel-slide-leave-to {
  transform: translateX(100%);
}
```

Remove the old `.panel-slide-*` rules.

- [ ] **Step 3: Verify**

```bash
bun test
```

- [ ] **Step 4: Commit**

```bash
git add client/components/common/SettingsPanel.vue && git commit -m "fix: settings overlay fades, panel slides independently"
```

---

### Task 4: Throttle localStorage writes in useSettings (Bug 4)

**Files:**
- Modify: `client/composables/useSettings.ts`

- [ ] **Step 1: Replace direct save with throttled persist**

Replace the `updateSetting` and `saveSettings` logic:

```typescript
import { reactive } from 'vue'

// ... (Settings type, ViewerMode, ViewerOpenAs, defaults up to here unchanged)

const STORAGE_KEY = 'image-confusion-settings'

const defaults: Settings = {
  viewerMode: 'single',
  viewerOpenAs: 'popup',
  preloadPages: 2,
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...defaults }
    return { ...defaults, ...JSON.parse(raw) }
  } catch { return { ...defaults } }
}

// Module-level singleton
const state = reactive<Settings>(loadSettings())

// Throttled persist — at most 1 write per 150ms
let pendingSave: Settings | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

function schedulePersist(s: Settings): void {
  pendingSave = s
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    if (pendingSave) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pendingSave))
    }
    pendingSave = null
    saveTimer = null
  }, 150)
}

export function useSettings() {
  function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    state[key] = value
    schedulePersist({ ...state })
  }

  function resetSettings(): void {
    Object.assign(state, defaults)
    schedulePersist({ ...state })
  }

  return { settings: state, updateSetting, resetSettings }
}
```

- [ ] **Step 2: Verify**

```bash
bun test client/composables/useSettings.test.ts
bun test
```
Expected: all useSettings tests pass (5/5), no regression

- [ ] **Step 3: Commit**

```bash
git add client/composables/useSettings.ts && git commit -m "fix: throttle localStorage writes in useSettings (150ms)"
```

---

### Task 5: Fix ViewerContent (Bugs 3, 5, 6)

**Files:**
- Modify: `client/components/viewer/ViewerContent.vue`

This task combines 3 bugs in one file. Each sub-section is independent.

- [ ] **Subtask A: Bug 6 — Black screen + scrollbar fix**

In `<script setup>`:
```typescript
const photoSwipeLoading = ref(true)
```

In `onMounted`, after `await loadImageDimensions()` but before `initPhotoSwipe()`:
When PhotoSwipe inits and the `change` event fires, set `photoSwipeLoading = false`.

In `<template>`, inside single-mode section:
```html
<div v-if="mode === 'single'">
  <div v-if="photoSwipeLoading" class="pswp-loading">
    <p>加载中...</p>
  </div>
</div>
```

CSS:
```css
.pswp-loading {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 1.2rem;
  z-index: 2;
}
```

Also ensure `.viewer-content.mode-single` does not overflow:
```css
.viewer-content.mode-single {
  overflow: hidden;
}
```

- [ ] **Subtask B: Bug 3 — Scroll mode performance**

**Replace the scroll tracking implementation:**

Remove the `onScrollModeScroll` function (lines 159-181) and the RAF variable.

Replace the scroll mode template with:
```html
<div
  v-else-if="mode === 'scroll'"
  ref="scrollContainer"
  class="scroll-view"
>
  <div
    v-for="i in totalPages"
    :key="i"
    :data-page-index="i - 1"
    class="scroll-page"
    :style="{ display: (loadedImages.has(i - 1) || Math.abs(i - 1 - currentPage) <= 5) ? '' : 'none' }"
  >
    <img
      v-if="loadedImages.has(i - 1)"
      :src="pageUrl(i - 1)"
      :alt="`Page ${i}`"
      class="scroll-img"
    />
    <div v-else class="scroll-placeholder" />
  </div>
</div>
```

Note: The `:style` expression hides pages more than 5 away from current page (simple DOM culling).

Update CSS for scroll mode:
```css
.scroll-view {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 60px;
  padding-bottom: 24px;
  will-change: transform;        /* promote to own compositor layer */
}

.scroll-page {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
  contain: layout style paint;   /* skip off-screen rendering */
  content-visibility: auto;
}

.scroll-img {
  width: 100%;
  height: auto;
  display: block;
}
```

Update the `setupScrollObserver` to use `threshold: 0.3` for current page detection:

```typescript
let pageObserver: IntersectionObserver | null = null

function setupScrollObserver() {
  if (pageObserver) pageObserver.disconnect()
  pageObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.getAttribute('data-page-index') || '', 10)
        if (!isNaN(idx)) {
          currentPage.value = idx
          loadRange(idx - 5, idx + 5)  // cull distant pages
        }
      }
    }
  }, { rootMargin: '200px' })

  if (scrollContainer.value) {
    scrollContainer.value.querySelectorAll('[data-page-index]').forEach(el =>
      pageObserver!.observe(el)
    )
  }
}
```

Remove the `@scroll="onScrollModeScroll"` from the scroll template.

In `onUnmounted`:
```typescript
if (pageObserver) { pageObserver.disconnect(); pageObserver = null }
```

- [ ] **Subtask C: Bug 5 — Zoom for scroll/double modes**

Add to `<script setup>`:
```typescript
const zoomLevel = ref(1)
const panOffset = ref({ x: 0, y: 0 })
let isPanning = false
let panStart = { x: 0, y: 0 }

function handleWheel(e: WheelEvent) {
  if (!e.ctrlKey) return
  e.preventDefault()
  const delta = e.deltaY < 0 ? 0.1 : -0.1
  zoomLevel.value = Math.max(0.5, Math.min(5, zoomLevel.value + delta))
}

function handleMouseDown(e: MouseEvent) {
  if (zoomLevel.value <= 1) return
  isPanning = true
  panStart = { x: e.clientX - panOffset.value.x, y: e.clientY - panOffset.value.y }
  e.preventDefault()
}

function handleMouseMove(e: MouseEvent) {
  if (!isPanning) return
  panOffset.value = { x: e.clientX - panStart.x, y: e.clientY - panStart.y }
}

function handleMouseUp() {
  isPanning = false
}

function resetZoom() {
  zoomLevel.value = 1
  panOffset.value = { x: 0, y: 0 }
}
```

Bind events in `onMounted`:
```typescript
document.addEventListener('wheel', handleWheel, { passive: false })
document.addEventListener('mousedown', handleMouseDown)
document.addEventListener('mousemove', handleMouseMove)
document.addEventListener('mouseup', handleMouseUp)
```

Clean up in `onUnmounted`:
```typescript
document.removeEventListener('wheel', handleWheel)
document.removeEventListener('mousedown', handleMouseDown)
document.removeEventListener('mousemove', handleMouseMove)
document.removeEventListener('mouseup', handleMouseUp)
```

Apply zoom to scroll/double images:
```html
<img
  :src="pageUrl(i - 1)"
  :style="{ transform: `scale(${zoomLevel}) translate(${panOffset.x}px, ${panOffset.y}px)`, cursor: zoomLevel > 1 ? 'grab' : 'default' }"
  ...
/>
```

For double mode, similar zoom style on `.double-img`.

Add double-click to reset zoom:
```typescript
function onDoubleClick(e: MouseEvent) {
  if (props.mode !== 'double') return
  resetZoom()
  // ... existing spread navigation
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) prevSpread()
  else nextSpread()
}
```

Wait, that conflicts - double-click should reset zoom first then navigate. Actually, let's make the zoom behavior consistent: double-click resets zoom to 1, single-click navigates (for double mode) or does nothing (for scroll mode). Remove the navigation from the double-click handler and keep it in the existing click handler.

Actually, looking at the existing code: `onDoubleClick` is used by the double mode for spread navigation via `@click` (not @dblclick). Don't rename it. Just add resetZoom to a separate `dblclick` handler.

Better approach: Add a separate `handleDblClick` that resets zoom. Don't interfere with the existing single-click spread nav.

```typescript
function handleDblClick() {
  resetZoom()
}
```

Bind in template:
```html
@dblclick="handleDblClick"
```

Add to both scroll pages and double spreads.

- [ ] **Step 2: Verify**

```bash
bun test
```

- [ ] **Step 3: Commit**

```bash
git add client/components/viewer/ViewerContent.vue && git commit -m "fix: scroll perf, zoom support, loading indicator in viewer"
```

---

### Task 6: Dev server cleanup on terminal close (Bug 7)

**Files:**
- Create: `scripts/dev.sh`
- Create: `scripts/.gitkeep`
- Modify: `package.json`

- [ ] **Step 1: Create dev.sh**

```bash
#!/bin/bash
# scripts/dev.sh — dev server wrapper with auto-cleanup
# Git Bash (Windows): closing the terminal triggers EXIT trap → kills bun child processes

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

Make executable:
```bash
chmod +x scripts/dev.sh
```

- [ ] **Step 2: Create .gitkeep so scripts/ dir is tracked**

```bash
touch scripts/.gitkeep
```

- [ ] **Step 3: Update package.json dev script**

Replace:
```json
"dev": "bun run --parallel dev:server dev:client",
```
With:
```json
"dev": "bash scripts/dev.sh",
```

- [ ] **Step 4: Verify**

```bash
bun test
```

- [ ] **Step 5: Commit**

```bash
git add scripts/ package.json && git commit -m "fix: dev.sh wrapper with EXIT trap for clean shutdown"
```

---

### Task 7: Integration verification

- [ ] **Step 1: Run full test suite**

```bash
bun test
```
Expected: 144 pass (145 total, 1 pre-existing fail)

- [ ] **Step 2: Manual verification checklist**

```bash
bun run dev
```

1. Gear button in gallery has shadow, hover turns accent green, active sinks
2. Settings overlay fades in/out, panel slides from right
3. Rapid clicking mode buttons doesn't cause lag
4. Scroll mode: smooth scrolling with large comic images (60fps)
5. Scroll mode: Ctrl+wheel zooms at cursor position, double-click resets
6. Single mode: shows "加载中..." briefly, then PhotoSwipe loads with no black screen
7. Single mode: no scrollbar visible
8. Close terminal → `curl http://localhost:3000` fails

- [ ] **Step 3: Clean up test artifacts**

```bash
ls tmp/ && rm -rf tmp/gallery-* tmp/previews
```

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git status --short
```
