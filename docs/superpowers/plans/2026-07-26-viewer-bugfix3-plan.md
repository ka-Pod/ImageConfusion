# Viewer Bugfix 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix 16 bugs in the viewer system (ScrollLayout, useZoomPan, DoubleLayout, SingleLayout) and add component test coverage.

**Architecture:** All fixes are scoped to existing files. ScrollLayout gets a new `programmaticScrollTarget` mechanism to break the scroll→emit→watch→scroll loop. `useZoomPan.zoomStyle` adds `translate()` for drag-to-pan. DoubleLayout/SingleLayout add drag-distance tracking to prevent zoom-state click confusion.

**Tech Stack:** Vue 3 + TypeScript + Bun

## Global Constraints

- All new/modified code must maintain existing coding style (kebab-case filenames, `type` over `interface`, strict mode)
- Each existing (`bun:test`) task ends with `bun test` passing (146 existing pass, 1 pre-existing fail)
- `bun run build` passes (type-check via vue-tsc)
- No test artifacts left behind (check `tmp/`, `storage-test-*/`)
- Each commit must include the test file changes
- Composable/utility tests (no DOM) → `*.test.ts` + `bun test`
- Component tests (need DOM mount) → `*.vitest.ts` + `bunx vitest run`

---

## Testing Infrastructure

### Runner boundaries

| Runner | File pattern | Used for | Command |
|--------|-------------|----------|---------|
| `bun test` | `*.test.ts` | Composables (`useZoomPan`), utility functions, server tests | `bun test` |
| `vitest` | `*.vitest.ts` | **Vue component tests** that need `mount()` / `@vue/test-utils` | `cd client && bunx vitest run` |

### vitest setup

A minimal `client/vitest.config.ts`:

```typescript
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    include: ['**/*.vitest.ts'],
  },
})
```

### Component test conventions

1. **Place**: `*.vitest.ts` in same directory as the component under test
2. **Imports**: `import { describe, it, expect } from 'vitest'` + `import { mount } from '@vue/test-utils'`
3. **Pattern**: `mount(Component, { props: {...} })` → interact → assert on DOM or emitted events
4. **No internal state access**: Test behavior only (what renders, what emits), not internal vars like `fromScroll`
5. **No mock of project's own logic**: Mock only browser APIs (IntersectionObserver, ResizeObserver)

---

### Task 1: useZoomPan — panOffset in zoomStyle

**Files:**
- Modify: `client/components/viewer/composables/useZoomPan.ts:51-62`
- Modify: `client/components/viewer/composables/useZoomPan.test.ts`

**Interfaces:**
- Consumes: `panOffset` ref (already exists), `zoomLevel` ref (already exists)
- Produces: `zoomStyle` computed now includes `translate(panX, panY)` in transform string

**Problem:** `zoomStyle` returns `transform: scale(N)` without `translate`. `panOffset` is updated by `handleMouseMove`/`clampPanOffset` but never applied to the DOM, so dragging after zoom has no visual effect.

- [ ] **Step 1: Write failing test**

Add to `useZoomPan.test.ts`:
```typescript
import { describe, it, expect } from 'bun:test'
import { useZoomPan } from './useZoomPan'

describe('useZoomPan zoomStyle', () => {
  it('includes translate in zoomStyle transform when panOffset changes', () => {
    const { zoomStyle, panOffset, zoomLevel } = useZoomPan()
    zoomLevel.value = 2
    panOffset.value = { x: 100, y: 50 }
    const style = zoomStyle.value
    // transform should include both scale and translate
    expect(style.transform).toContain('scale(2)')
    expect(style.transform).toContain('translate(100px, 50px)')
  })

  it('resets translate when zoom resets', () => {
    const { zoomStyle, panOffset, zoomLevel, resetZoom } = useZoomPan()
    zoomLevel.value = 2
    panOffset.value = { x: 100, y: 50 }
    resetZoom()
    const style = zoomStyle.value
    expect(style.transform).toContain('scale(1)')
    expect(style.transform).toContain('translate(0px, 0px)')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd client && bun test composables/useZoomPan
```
Expected: FAIL — transform does not contain "translate"

- [ ] **Step 3: Fix zoomStyle to include translate**

In `useZoomPan.ts`, change the `zoomStyle` computed for transform mode (lines 58-62):

```typescript
return {
  transform: `scale(${zoomLevel.value}) translate(${panOffset.value.x}px, ${panOffset.value.y}px)`,
  transformOrigin: `${lastTransformOrigin.value.x}% ${lastTransformOrigin.value.y}%`,
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd client && bun test composables/useZoomPan
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add client/components/viewer/composables/useZoomPan.ts client/components/viewer/composables/useZoomPan.test.ts
git commit -m "fix: include panOffset translate in useZoomPan zoomStyle (Bug 12)"
```

---

### Task 2: DoubleLayout — gap→0 + drag/click conflict + test

**Files:**
- Modify: `client/components/viewer/layouts/DoubleLayout.vue`
- Create: `client/components/viewer/layouts/DoubleLayout.vitest.ts` (vitest)

**Interfaces:**
- Consumes: Props (`currentPage`, `totalPages`, `pageUrl`), `useZoomPan` return values
- Produces: DoubleLayout component with gap:0 and drag-safe click handler

- [ ] **Step 1: Set gap to 0 in CSS**

In `DoubleLayout.vue` styles, change both `.double-wrapper` and `.double-zoom-layer`:

```css
.double-wrapper {
  /* remove or set gap: 0 */
  gap: 0;
}
.double-zoom-layer {
  gap: 0;
}
```

- [ ] **Step 2: Add drag-distance tracking to prevent zoom-state click confusion**

In `DoubleLayout.vue` script:

```typescript
// After spreadRef ref
let clickStartX = 0
let clickStartY = 0

// In handleMouseDown, add position tracking
function handleMouseDown(e: MouseEvent) {
  clickStartX = e.clientX
  clickStartY = e.clientY
  // ... existing zoom drag setup (isDragging, dragStart, etc.)
}

// In onSpreadClick, check distance
function onSpreadClick(e: MouseEvent) {
  const dx = Math.abs(e.clientX - clickStartX)
  const dy = Math.abs(e.clientY - clickStartY)
  if (dx > 5 || dy > 5) return  // was a drag, not a click

  if (!spreadRef.value) return
  const rect = spreadRef.value.getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    emit('prevPage')
  } else {
    emit('nextPage')
  }
}
```

- [ ] **Step 3: Write DoubleLayout test**

Create `DoubleLayout.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { mount } from '@vue/test-utils'
import DoubleLayout from './DoubleLayout.vue'

function createWrapper(props = {}) {
  return mount(DoubleLayout, {
    props: {
      pageUrl: (i: number) => `/page/${i}`,
      totalPages: 10,
      currentPage: 0,
      ...props,
    },
  })
}

describe('DoubleLayout', () => {
  it('renders spread with 2 pages when currentPage is even and not last', () => {
    const wrapper = createWrapper({ currentPage: 2 })
    const imgs = wrapper.findAll('img')
    expect(imgs.length).toBe(2)
    expect(imgs[0].attributes('src')).toBe('/page/2')
    expect(imgs[1].attributes('src')).toBe('/page/3')
  })

  it('renders single page for last odd page', () => {
    const wrapper = createWrapper({ currentPage: 9, totalPages: 10 })
    const imgs = wrapper.findAll('img')
    expect(imgs.length).toBe(1)
    expect(imgs[0].attributes('src')).toBe('/page/9')
  })

  it('shows prev arrow only when not first page', () => {
    const wrapper = createWrapper({ currentPage: 0 })
    expect(wrapper.find('.nav-arrow--prev').exists()).toBe(false)
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(true)

    const wrapper2 = createWrapper({ currentPage: 5 })
    expect(wrapper2.find('.nav-arrow--prev').exists()).toBe(true)
    expect(wrapper2.find('.nav-arrow--next').exists()).toBe(true)
  })

  it('hides next arrow on last page', () => {
    const wrapper = createWrapper({ currentPage: 9, totalPages: 10 })
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(false)
  })

  it('emits prevPage/nextPage on click halves', async () => {
    const wrapper = createWrapper({ currentPage: 5 })

    // Mock getBoundingClientRect
    const el = wrapper.find('.double-wrapper').element as HTMLElement
    el.getBoundingClientRect = () => ({
      left: 0, top: 0, width: 800, height: 600,
      right: 800, bottom: 600, x: 0, y: 0,
    } as DOMRect)

    await el.dispatchEvent(new MouseEvent('click', { clientX: 100 }))
    expect(wrapper.emitted('prevPage')).toBeTruthy()

    await el.dispatchEvent(new MouseEvent('click', { clientX: 700 }))
    expect(wrapper.emitted('nextPage')).toBeTruthy()
  })

  it('zoomStyle is applied to zoom-layer', () => {
    // This is a basic existence check — full zoomStyle test is in useZoomPan.test
    const wrapper = createWrapper()
    expect(wrapper.find('.double-zoom-layer').exists()).toBe(true)
  })
})
```

- [ ] **Step 4: Run test**

```bash
cd client && bun test layouts/DoubleLayout
```
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add client/components/viewer/layouts/DoubleLayout.vue client/components/viewer/layouts/DoubleLayout.test.ts
git commit -m "fix: DoubleLayout gap 0 + drag-safe click (Bugs 13, 16)"
```

---

### Task 3: SingleLayout — drag/click conflict + test

**Files:**
- Modify: `client/components/viewer/layouts/SingleLayout.vue`
- Create: `client/components/viewer/layouts/SingleLayout.vitest.ts` (vitest)

- [ ] **Step 1: Add drag-distance tracking to SingleLayout**

In `SingleLayout.vue`, add:

```typescript
// After wrapperRef
let clickStartX = 0
let clickStartY = 0

function handleMouseDown(e: MouseEvent) {
  clickStartX = e.clientX
  clickStartY = e.clientY
  // ... existing zoom drag setup
}

function handleClick(e: MouseEvent) {
  const dx = Math.abs(e.clientX - clickStartX)
  const dy = Math.abs(e.clientY - clickStartY)
  if (dx > 5 || dy > 5) return  // was a drag, not a click

  if (!wrapperRef.value) return
  const rect = wrapperRef.value.getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    emit('prevPage')
  } else {
    emit('nextPage')
  }
}
```

- [ ] **Step 2: Write SingleLayout test**

Create `SingleLayout.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { mount } from '@vue/test-utils'
import SingleLayout from './SingleLayout.vue'

function createWrapper(props = {}) {
  return mount(SingleLayout, {
    props: {
      src: '/page/0',
      totalPages: 10,
      currentPage: 0,
      ...props,
    },
  })
}

describe('SingleLayout', () => {
  it('renders image with correct src', () => {
    const wrapper = createWrapper()
    const img = wrapper.find('img')
    expect(img.attributes('src')).toBe('/page/0')
  })

  it('hides prev arrow on first page', () => {
    const wrapper = createWrapper({ currentPage: 0 })
    expect(wrapper.find('.nav-arrow--prev').exists()).toBe(false)
    // Next arrow visible unless last page
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(true)
  })

  it('shows both arrows on middle page', () => {
    const wrapper = createWrapper({ currentPage: 5 })
    expect(wrapper.find('.nav-arrow--prev').exists()).toBe(true)
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(true)
  })

  it('hides next arrow on last page', () => {
    const wrapper = createWrapper({ currentPage: 9, totalPages: 10 })
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(false)
  })

  it('emits prevPage/nextPage on click halves', async () => {
    const wrapper = createWrapper({ currentPage: 5 })
    const el = wrapper.find('.single-wrapper').element as HTMLElement
    el.getBoundingClientRect = () => ({
      left: 0, top: 0, width: 800, height: 600,
      right: 800, bottom: 600, x: 0, y: 0,
    } as DOMRect)

    await el.dispatchEvent(new MouseEvent('click', { clientX: 100 }))
    expect(wrapper.emitted('prevPage')).toBeTruthy()

    await el.dispatchEvent(new MouseEvent('click', { clientX: 700 }))
    expect(wrapper.emitted('nextPage')).toBeTruthy()
  })
})
```

- [ ] **Step 3: Run test**

```bash
cd client && bun test layouts/SingleLayout
```
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add client/components/viewer/layouts/SingleLayout.vue client/components/viewer/layouts/SingleLayout.test.ts
git commit -m "fix: SingleLayout drag-safe click (Bug 16)"
```

---

### Task 4: ScrollLayout — all bug fixes

**Files:**
- Modify: `client/components/viewer/layouts/ScrollLayout.vue`

**Changes overview (12 bug fixes in one file):**

| Bug | Change | Location |
|-----|--------|----------|
| 1 | Remove `emit('update:currentPage')` from IntersectionObserver | `setupObserver()` |
| 2 | Add `scrollToPage(props.currentPage)` in onMounted | `onMounted()` |
| 3 | Wrap toolbarVisible emit in `props.scrollDisplayMode === 'single'` check | `onScrollThrottled()` |
| 4 | Ensure `updatePagePositions()` before `scrollToPage()` | `onMounted()` |
| 5 | Replace hardcoded `1500` with pagePositions lookup | scroll-end timer |
| 6 | Use dynamic `baseGap` instead of hardcoded `8` | Zoom handler |
| 7 | Skip margin compensation for unloaded images (`naturalHeight > 0`) | Zoom handler |
| 8 | Add `error` event listener to images | `setImgRef()` |
| 9 | Add bounds check to `scrollToPage()` | `scrollToPage()` |
| 10 | No code change — acknowledge design | (documentation only) |
| 11 | Remove `img.src = ''` before `removeAttribute('src')` | `reconcileImages()` |
| 15 | Add `programmaticScrollTarget` to break smooth-scroll loop | `scrollToPage()` + `onScrollThrottled()` + `watch` |

- [ ] **Step 1: Remove IntersectionObserver emit (Bug 1)**

In `setupObserver()`, change the observer callback:

```typescript
observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      const idx = parseInt(entry.target.getAttribute('data-page-index') || '', 10)
      if (!isNaN(idx)) {
        reconcileImages(idx)
        // ❌ Remove: emit('update:currentPage', idx)
      }
    }
  }
}, { rootMargin: '-52px 0px 0px 0px', threshold: 0.1 })
```

- [ ] **Step 2: Fix onMounted ordering and add scrollToPage (Bugs 2, 4)**

Change the end of `onMounted`:

```typescript
onMounted(async () => {
  await nextTick()
  setupObserver()
  setupMutationObserver()
  reconcileImages(0)
  updatePagePositions()       // Bug 4: calculate positions before navigating
  updateSnapBehavior()
  if (props.currentPage > 0) { // Bug 2: scroll to non-zero initial page
    scrollToPage(props.currentPage)
  }
  // ... resizeObserver stays
})
```

- [ ] **Step 3: Add programmaticScrollTarget + toolbarVisible guard (Bugs 3, 15)**

Add new module-level variables:

```typescript
// After lastReconciledCenter
let programmaticScrollTarget: number | null = null
let programmaticScrollGuard = false
```

Replace the entire `onScrollThrottled` function:

```typescript
function onScrollThrottled() {
  cancelAnimationFrame(scrollRafId)
  scrollRafId = requestAnimationFrame(() => {
    if (!scrollContainer.value) return

    if (positionsDirty) updatePagePositions()
    const container = scrollContainer.value
    const st = container.scrollTop

    // Bug 15: During programmatic smooth scroll, suppress emit until near target
    if (programmaticScrollTarget !== null) {
      const target = pagePositions.find(p => p.index === programmaticScrollTarget)
      if (target && Math.abs(st - target.top) > 100) {
        return  // still animating, skip this frame
      }
      // Reached target (or no target found) — clear guard
      programmaticScrollTarget = null
      programmaticScrollGuard = false
    }

    // Bug 3: toolbar hide/show only in single-page mode
    if (props.scrollDisplayMode === 'single') {
      if (st > lastScrollTop) emit('toolbarVisible', false)
      else if (st < lastScrollTop) emit('toolbarVisible', true)
    }
    lastScrollTop = st

    const scrollCenter = st + container.clientHeight / 2
    let closestIdx = 0
    let closestDist = Infinity
    for (const p of pagePositions) {
      const elCenter = p.top + p.height / 2
      const dist = Math.abs(elCenter - scrollCenter)
      if (dist < closestDist) {
        closestDist = dist
        closestIdx = p.index
      }
    }

    fromScroll = true
    emit('update:currentPage', closestIdx)

    if (Math.abs(closestIdx - lastReconciledCenter) > 1) {
      reconcileImages(closestIdx)
      lastReconciledCenter = closestIdx
    }
  })

  // Bug 5: scroll-end timer using pagePositions instead of hardcoded 1500
  if (scrollEndTimer) clearTimeout(scrollEndTimer)
  scrollEndTimer = setTimeout(() => {
    if (!scrollContainer.value) return
    if (positionsDirty) updatePagePositions()
    const scrollCenter = scrollContainer.value.scrollTop + scrollContainer.value.clientHeight / 2
    let closestIdx = 0
    let closestDist = Infinity
    for (const p of pagePositions) {
      const elCenter = p.top + p.height / 2
      const dist = Math.abs(elCenter - scrollCenter)
      if (dist < closestDist) { closestDist = dist; closestIdx = p.index }
    }
    reconcileImages(closestIdx)
  }, 300)
}
```

- [ ] **Step 4: Fix Shift+zoom margin compensation (Bugs 6, 7)**

In `handleWheel`, replace the zoom-margin loop:

```typescript
if (e.shiftKey) {
  e.preventDefault()
  const delta = e.deltaY > 0 ? -0.1 : 0.1
  zoomLevel = Math.max(0.5, Math.min(3, zoomLevel + delta))

  const container = scrollContainer.value
  if (!container) return
  const cards = container.querySelectorAll<HTMLElement>('[data-page-index]')
  cards.forEach((card, i) => {
    const img = card.querySelector<HTMLElement>('img')
    if (!img) return
    img.style.transform = `scale(${zoomLevel})`
    img.style.transformOrigin = 'center top'
    img.style.transition = 'transform 0.1s ease'

    if (zoomLevel > 1 && i < cards.length - 1) {
      // Bug 7: only compensate if image has loaded (has natural height)
      if (img.naturalHeight > 0) {
        // Bug 6: use actual gap instead of hardcoded 8
        const baseGap = props.scrollDisplayMode === 'single' ? 8 : props.scrollGap
        card.style.marginBottom = (baseGap + img.offsetHeight * (zoomLevel - 1)) + 'px'
      } else {
        card.style.marginBottom = ''
      }
    } else {
      card.style.marginBottom = ''
    }
  })

  updatePagePositions()
  isZoomed = zoomLevel !== 1
  return
}
```

- [ ] **Step 5: Add image error handler (Bug 8)**

In `setImgRef`, after the `load` event listener block, add:

```typescript
el.addEventListener('error', () => {
  positionsDirty = true
  updateSnapBehavior()
}, { once: true })
```

- [ ] **Step 6: Fix scrollToPage bounds + programmaticScrollTarget (Bugs 9, 15)**

Replace `scrollToPage`:

```typescript
function scrollToPage(index: number) {
  if (!scrollContainer.value) return
  if (positionsDirty) updatePagePositions()
  const safeIndex = Math.max(0, Math.min(index, props.totalPages - 1)) // Bug 9
  const pos = pagePositions.find(p => p.index === safeIndex)
  if (pos) {
    // Bug 15: set programmatic target to prevent scroll-feedback loop
    programmaticScrollTarget = safeIndex
    programmaticScrollGuard = true
    scrollContainer.value.scrollTo({ top: pos.top, behavior: 'smooth' })
  }
}
```

- [ ] **Step 7: Fix reconcileImages src removal (Bug 11)**

```typescript
// In reconcileImages, replace:
//   img.src = ''
//   img.removeAttribute('src')
// With just:
img.removeAttribute('src')
```

- [ ] **Step 8: Update watch to handle programmaticScrollGuard (Bug 15)**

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

- [ ] **Step 9: Run existing tests**

```bash
cd client && bun test layouts/ScrollLayout 2>&1 || echo "No existing ScrollLayout test"
bun test
```
Expected: 146 pass, 1 pre-existing fail

- [ ] **Step 10: Commit**

```bash
git add client/components/viewer/layouts/ScrollLayout.vue
git commit -m "fix: ScrollLayout - all bug fixes (Bugs 1-11, 15)

- Remove IntersectionObserver emit (Bug 1)
- Add onMounted scrollToPage (Bug 2)
- toolbarVisible guard single-page only (Bug 3)
- pagePositions before scrollToPage (Bug 4)
- scroll-end timer uses pagePositions (Bug 5)
- dynamic baseGap for zoom margin (Bug 6)
- skip margin for unloaded images (Bug 7)
- image error handler (Bug 8)
- scrollToPage bounds check (Bug 9)
- remove redundant src='' assignment (Bug 11)
- programmaticScrollTarget break scroll loop (Bug 15)"
```

---

### Task 5: vitest setup + ScrollLayout + ViewerContent + ViewerToolbar tests

**Files:**
- Create: `client/vitest.config.ts`
- Create: `client/components/viewer/layouts/ScrollLayout.vitest.ts` (vitest)
- Create: `client/components/viewer/ViewerContent.vitest.ts` (vitest)
- Create: `client/components/viewer/ViewerToolbar.vitest.ts` (vitest)

- [ ] **Step 1: Create vitest config**

Create `client/vitest.config.ts`:

```typescript
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    include: ['**/*.vitest.ts'],
  },
})
```

Verify vitest can run:
```bash
cd client && bunx vitest run
```
Expected: No test files found (or a run with 0 matches, which means config works)

- [ ] **Step 2: Write ScrollLayout spec**

Create `ScrollLayout.vitest.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ScrollLayout from './ScrollLayout.vue'

function createWrapper(props = {}) {
  return mount(ScrollLayout, {
    props: {
      pageUrl: (i: number) => `/page/${i}`,
      totalPages: 10,
      currentPage: 0,
      scrollGap: 16,
      scrollDisplayMode: 'multi',
      ...props,
    },
  })
}

describe('ScrollLayout', () => {
  it('renders 10 pages', () => {
    const wrapper = createWrapper()
    const pages = wrapper.findAll('[data-page-index]')
    expect(pages.length).toBe(10)
  })

  it('adds single-page class in single mode', () => {
    const wrapper = createWrapper({ scrollDisplayMode: 'single' })
    expect(wrapper.find('.scroll-container--single').exists()).toBe(true)
  })

  it('sets data-page-index sequentially', () => {
    const wrapper = createWrapper()
    wrapper.findAll('[data-page-index]').forEach((p, i) => {
      expect(p.attributes('data-page-index')).toBe(String(i))
    })
  })

  it('renders img elements inside each page', () => {
    const wrapper = createWrapper()
    const imgs = wrapper.findAll('img')
    expect(imgs.length).toBe(10)
  })

  it('watch on currentPage does not throw', async () => {
    const wrapper = createWrapper()
    await wrapper.setProps({ currentPage: 5 })
    // Just verify no crash
    expect(true).toBe(true)
  })
})
```

Run: `cd client && npx vitest run`
Expected: PASS

- [ ] **Step 3: Write ViewerContent spec**

Create `ViewerContent.vitest.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ViewerContent from './ViewerContent.vue'

describe('ViewerContent', () => {
  it('renders without crashing', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10, mode: 'single' },
    })
    expect(wrapper.find('.viewer-content').exists()).toBe(true)
  })

  it('emits close on Escape keydown', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10, mode: 'single' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toBeTruthy()
  })

  it('handles ArrowLeft keydown without error', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 5, totalPages: 10, mode: 'single' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(true).toBe(true)
  })

  it('prevents default on ArrowUp', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10, mode: 'single' },
    })
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true })
    document.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
```

Run: `cd client && npx vitest run`
Expected: PASS

- [ ] **Step 4: Write ViewerToolbar spec**

Create `ViewerToolbar.vitest.ts`:

```typescript
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ViewerToolbar from './ViewerToolbar.vue'

function createWrapper(props = {}) {
  return mount(ViewerToolbar, {
    props: { currentPage: 0, totalPages: 10, mode: 'single', scrollDisplayMode: 'multi', hidden: false, ...props },
  })
}

describe('ViewerToolbar', () => {
  it('shows page indicator', () => {
    expect(createWrapper().text()).toContain('1 / 10')
  })

  it('updates indicator on page change', () => {
    expect(createWrapper({ currentPage: 4 }).text()).toContain('5 / 10')
  })

  it('applies hidden class', () => {
    expect(createWrapper({ hidden: true }).find('.hidden').exists()).toBe(true)
  })

  it('emits close on button click', () => {
    const w = createWrapper()
    w.find('.toolbar-btn-close').trigger('click')
    expect(w.emitted('close')).toBeTruthy()
  })

  it('shows toggle button only in scroll mode', () => {
    expect(createWrapper({ mode: 'scroll' }).findAll('button').length).toBeGreaterThan(1)
    expect(createWrapper({ mode: 'single' }).findAll('button').length).toBe(1)
  })

  it('emits toggleScrollDisplayMode', () => {
    const w = createWrapper({ mode: 'scroll' })
    w.findAll('button').forEach(b => { if (!b.classes().includes('toolbar-btn-close')) b.trigger('click') })
    expect(w.emitted('toggleScrollDisplayMode')).toBeTruthy()
  })
})
```

Run: `cd client && npx vitest run`
Expected: PASS

- [ ] **Step 5: Run both suites**

```bash
# Backend/utility tests
bun test

# Component tests
cd client && npx vitest run
```
Expected: Both pass

- [ ] **Step 6: Commit**

```bash
git add client/vitest.config.ts client/components/viewer/layouts/ScrollLayout.vitest.ts client/components/viewer/ViewerContent.vitest.ts client/components/viewer/ViewerToolbar.vitest.ts
git commit -m "test: add vitest config + ScrollLayout/ViewerContent/ViewerToolbar component tests"
```

---

## Complete Verification

After all tasks, run:

```bash
bun test                     # all pass
git status --short           # no unexpected files
ls tmp/                      # empty
ls storage-test-* 2>/dev/null && echo "ERROR: test storage left"  # no output
```

Final commit report must include:
- Files modified/created
- What bugs were fixed
- Verification commands executed
- Any residual risks
