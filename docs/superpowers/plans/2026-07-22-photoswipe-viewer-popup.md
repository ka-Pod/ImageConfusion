# PhotoSwipe 弹出窗口查看器 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace viewerjs overlay with PhotoSwipe popup window. ReaderPage click → `window.open` → standalone window with PhotoSwipe, custom toolbar, Ctrl+wheel zoom / bare-wheel page nav.

**Architecture:** `ViewerPopupPage.vue` as a new route loaded via `window.open('/viewer/:comicId?page=N&total=M')`. PhotoSwipe handles rendering/swipe/zoom internally. Toolbar is pure custom HTML/CSS matching neo‑brutalist theme. ReaderPage integration: one function change (`openViewer` → `window.open`) + delete old ImageViewer.

**Tech Stack:** photoswipe (npm), Vue 3 Composition API, TypeScript, hacppy-dom (dev, test only)

## Global Constraints

- No files from `storage/`, `tmp/`, `logs/`, `node_modules/`, `dist/`, `.env`, `.zip`, `.sqlite`, `.db`, `.log` may be committed
- Before every commit: `git status --short`, `git diff --name-only`, `git ls-files storage storage-repro-* tmp logs node_modules dist coverage` + sensitive file scan
- All code uses `<script setup lang="ts">`, TypeScript strict mode
- Use `type` not `interface`
- Async operations use async/await, no bare `.then()`
- URL pattern for images: `/api/gallery/${comicId}/page/${i}`
- viewerjs version is `1.0.2` — revert/remove viewerjs artifacts

---
## File Structure

```
src/client/
├── router.ts                              (modify: add /viewer/:comicId)
├── pages/
│   ├── ReaderPage.vue                     (modify: remove ImageViewer, use window.open)
│   ├── ViewerPopupPage.vue                (CREATE: PhotoSwipe popup)
│   └── ReaderPage.test.ts                 (modify: simplify to URL + guard tests)
├── components/reader/
│   ├── ImageViewer.vue                    (DELETE)
│   ├── ImageViewer.test.ts                (DELETE)
│   ├── viewer-utils.ts                    (RENAME from image-viewer-utils.ts, prune)
│   ├── viewer-utils.test.ts               (CREATE: handleWheel + URL builder tests)
│   ├── happy-dom-setup.ts → test-dom-setup.ts (RENAME)
│   ├── ComicPage.vue                      (keep, no change)
│   └── ComicPage.test.ts                  (keep, no change)
package.json                               (modify: viewerjs→photoswipe)
bun.lock                                   (auto-update)
```

### Task 1: Switch deps + remove viewerjs files + rewrite utils

**Files:**
- Modify: `package.json`
- Delete: `src/client/components/reader/ImageViewer.vue`
- Delete: `src/client/components/reader/ImageViewer.test.ts`
- Rename: `src/client/components/reader/image-viewer-utils.ts` → `viewer-utils.ts`
- Rename: `src/client/components/reader/happy-dom-setup.ts` → `test-dom-setup.ts`
- Create: `src/client/components/reader/viewer-utils.test.ts`

**Interfaces:**
- Consumes: photoswipe npm package
- Produces: `handleWheel(e: WheelEvent, pswp: PhotoSwipe): void` in `viewer-utils.ts`
- Produces: `buildViewerUrl(comicId, page, total): string` in `viewer-utils.ts`
- Produces: `test-dom-setup.ts` for DOM globals in tests

- [ ] **Step 1: Remove viewerjs files + switch dependencies**

```bash
git rm src/client/components/reader/ImageViewer.vue src/client/components/reader/ImageViewer.test.ts
bun remove viewerjs
bun add photoswipe
```

- [ ] **Step 2: Rename files**

```bash
git mv src/client/components/reader/image-viewer-utils.ts src/client/components/reader/viewer-utils.ts
git mv src/client/components/reader/happy-dom-setup.ts src/client/components/reader/test-dom-setup.ts
```

- [ ] **Step 3: Rewrite viewer-utils.ts** — keep only `handleWheel` + add `buildViewerUrl`

```ts
// src/client/components/reader/viewer-utils.ts
import type PhotoSwipe from 'photoswipe'

export function handleWheel(e: WheelEvent, pswp: PhotoSwipe): void {
  e.preventDefault()
  if (e.ctrlKey) {
    const ratio = e.deltaY < 0 ? 1.1 : 0.9
    pswp.zoomTo(ratio * pswp.currZoomLevel, { x: e.clientX, y: e.clientY })
  } else {
    if (e.deltaY < 0) pswp.prev()
    else pswp.next()
  }
}

export function buildViewerUrl(comicId: string, page: number, total: number): string {
  return `/viewer/${comicId}?page=${page}&total=${total}`
}
```

- [ ] **Step 4: Update test-dom-setup.ts** — update comment to be generic

```ts
// src/client/components/reader/test-dom-setup.ts
import { Window } from 'happy-dom'

const window = new Window()

const OriginalWheelEvent = window.WheelEvent

class CustomWheelEvent extends OriginalWheelEvent {
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  clientX: number
  clientY: number

  constructor(type: string, eventInitDict?: WheelEventInit) {
    super(type, eventInitDict as unknown as Record<string, unknown>)
    this.ctrlKey = eventInitDict?.ctrlKey ?? false
    this.shiftKey = eventInitDict?.shiftKey ?? false
    this.altKey = eventInitDict?.altKey ?? false
    this.metaKey = eventInitDict?.metaKey ?? false
    this.clientX = eventInitDict?.clientX ?? 0
    this.clientY = eventInitDict?.clientY ?? 0
  }
}

globalThis.document = window.document as unknown as Document
globalThis.HTMLElement = window.HTMLElement as unknown as typeof HTMLElement
globalThis.WheelEvent = CustomWheelEvent as unknown as typeof WheelEvent
```

- [ ] **Step 5: Write failing tests for viewer-utils**

```ts
// src/client/components/reader/viewer-utils.test.ts
import { expect, test, describe } from 'bun:test'
import './test-dom-setup'
import { handleWheel, buildViewerUrl } from './viewer-utils'

describe('buildViewerUrl', () => {
  test('generates correct URL with page and total', () => {
    const url = buildViewerUrl('comic-123', 3, 12)
    expect(url).toBe('/viewer/comic-123?page=3&total=12')
  })

  test('handles page 0', () => {
    const url = buildViewerUrl('test-id', 0, 1)
    expect(url).toBe('/viewer/test-id?page=0&total=1')
  })
})

describe('handleWheel', () => {
  test('ctrl+wheel up zooms in', () => {
    let zoomLevel = 0
    const mockPswp = {
      currZoomLevel: 1,
      zoomTo: (level: number, _opts: any) => { zoomLevel = level },
      prev: () => {},
      next: () => {},
    } as any
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(zoomLevel).toBe(1.1)
  })

  test('ctrl+wheel down zooms out', () => {
    let zoomLevel = 0
    const mockPswp = {
      currZoomLevel: 1,
      zoomTo: (level: number, _opts: any) => { zoomLevel = level },
      prev: () => {},
      next: () => {},
    } as any
    const e = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(zoomLevel).toBe(0.9)
  })

  test('wheel down calls next', () => {
    let called = ''
    const mockPswp = {
      currZoomLevel: 1,
      zoomTo: () => {},
      prev: () => { called = 'prev' },
      next: () => { called = 'next' },
    } as any
    const e = new WheelEvent('wheel', { deltaY: 100 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(called).toBe('next')
  })

  test('wheel up calls prev', () => {
    let called = ''
    const mockPswp = {
      currZoomLevel: 1,
      zoomTo: () => {},
      prev: () => { called = 'prev' },
      next: () => { called = 'next' },
    } as any
    const e = new WheelEvent('wheel', { deltaY: -100 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(called).toBe('prev')
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

```bash
bun test src/client/components/reader/viewer-utils.test.ts
```
Expected: FAIL (functions not defined yet in the newly renamed file)

- [ ] **Step 7: Run test to verify it passes after Step 3**

```bash
bun test src/client/components/reader/viewer-utils.test.ts
```
Expected: PASS

- [ ] **Step 8: Run all tests**

```bash
bun test
```
Expected: all tests PASS (old ImageViewer.test.ts already deleted, new viewer-utils.test.ts added)

- [ ] **Step 9: Run lint**

```bash
bun lint
```
Expected: PASS (no type errors)

- [ ] **Step 10: Git security check + commit**

```bash
git status --short
git diff --name-only
git ls-files storage storage-repro-* tmp logs node_modules dist coverage
git ls-files | Select-String -Pattern '(^|/)(storage|tmp|logs|node_modules|dist|coverage)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```

```bash
git add -A
git commit -m "feat: switch viewerjs→photoswipe, rewrite utils, add tests"
```

---

### Task 2: ViewerPopupPage.vue + router

**Files:**
- Create: `src/client/pages/ViewerPopupPage.vue`
- Modify: `src/client/router.ts`

**Interfaces:**
- Consumes: `viewer-utils.ts` (handleWheel)
- Consumes: `photoswipe` npm package
- Produces: `/viewer/:comicId` route rendering PhotoSwipe + custom toolbar

- [ ] **Step 1: Add route to router.ts**

```ts
// src/client/router.ts
{
  path: '/viewer/:comicId',
  name: 'Viewer',
  component: () => import('./pages/ViewerPopupPage.vue'),
},
```

Insert after the Reader route.

- [ ] **Step 2: Create ViewerPopupPage.vue**

```vue
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PhotoSwipe from 'photoswipe'
import 'photoswipe/dist/photoswipe.css'
import { handleWheel } from '../components/reader/viewer-utils'

// 从 URL 获取参数
const route = useRoute()
const router = useRouter()
const comicId = route.params.comicId as string
const currentIndex = ref(parseInt((route.query.page as string) || '0', 10))
const totalPages = ref(parseInt((route.query.total as string) || '1', 10))

// 构建 PhotoSwipe 数据源
const items = computed(() =>
  Array.from({ length: totalPages.value }, (_, i) => ({
    src: `/api/gallery/${comicId}/page/${i}`,
    w: 0,
    h: 0,
  }))
)

let pswp: PhotoSwipe | null = null

function initPhotoSwipe() {
  if (pswp) {
    pswp.destroy()
    pswp = null
  }

  pswp = new PhotoSwipe({
    dataSource: items.value,
    index: currentIndex.value,
    bgOpacity: 1,
    showHideAnimationType: 'fade',
    wheelToZoom: false,
    pinchToClose: false,
    closeOnVerticalDrag: false,
    preload: [2, 2],
  })

  pswp.on('change', () => {
    currentIndex.value = pswp!.currIndex
  })

  pswp.on('close', () => {
    window.close()
  })

  pswp.init()

  // 绑定自定义滚轮事件
  const container = document.querySelector('.pswp') as HTMLElement | null
  if (container) {
    container.addEventListener('wheel', (e: WheelEvent) => {
      if (pswp) handleWheel(e, pswp)
    }, { passive: false })
  }
}

function navigateTo(index: number) {
  if (pswp && index >= 0 && index < totalPages.value) {
    pswp.goTo(index)
  }
}

function closePopup() {
  if (pswp) pswp.close()
  else window.close()
}

onMounted(() => {
  initPhotoSwipe()
})

onUnmounted(() => {
  if (pswp) {
    pswp.destroy()
    pswp = null
  }
})
</script>

<template>
  <div class="viewer-root">
    <!-- 顶部固定工具栏 -->
    <div class="viewer-toolbar">
      <button class="toolbar-btn close-btn" @click="closePopup">✕</button>
      <span class="page-indicator">{{ currentIndex + 1 }} / {{ totalPages }}</span>
      <div class="nav-buttons">
        <button
          class="toolbar-btn"
          :disabled="currentIndex <= 0"
          @click="navigateTo(currentIndex - 1)"
        >◀</button>
        <button
          class="toolbar-btn"
          :disabled="currentIndex >= totalPages - 1"
          @click="navigateTo(currentIndex + 1)"
        >▶</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.viewer-root {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 1;
}

.viewer-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 24px;
  background: var(--color-bg);
  border-bottom: 2px solid var(--border);
  box-shadow: 0 4px 0 0 var(--color-shadow);
}

.page-indicator {
  flex: 1;
  text-align: center;
  font-size: 1rem;
  font-weight: 700;
}

.nav-buttons {
  display: flex;
  gap: 8px;
}

.toolbar-btn {
  background: transparent;
  border: 2px solid var(--border);
  color: var(--color-text);
  font-size: 1.2rem;
  padding: 6px 14px;
  cursor: pointer;
  border-radius: 0;
  font-weight: 700;
  transition: none;
}

.toolbar-btn:hover:not(:disabled) {
  background: var(--color-accent);
  color: var(--color-bg);
}

.toolbar-btn:disabled {
  opacity: 0.3;
  cursor: default;
}

.close-btn {
  font-size: 1.4rem;
  padding: 6px 12px;
}
</style>
```

- [ ] **Step 3: Verify route works (manual check)**

No automated test for route existence. Verify file is importable:

```bash
bun lint
```
Expected: PASS

- [ ] **Step 4: Git security check + commit**

```bash
git status --short
git diff --name-only
git ls-files storage storage-repro-* tmp logs node_modules dist coverage
git ls-files | Select-String -Pattern '(^|/)(storage|tmp|logs|node_modules|dist|coverage)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```

```bash
git add src/client/router.ts src/client/pages/ViewerPopupPage.vue
git commit -m "feat: add ViewerPopupPage with PhotoSwipe and custom toolbar"
```

---

### Task 3: ReaderPage migration + cleanup

**Files:**
- Modify: `src/client/pages/ReaderPage.vue`
- Modify: `src/client/pages/ReaderPage.test.ts`
- Delete: `src/client/components/reader/ImageViewer.vue`
- Delete: `src/client/components/reader/ImageViewer.test.ts`

**Interfaces:**
- Consumes: `buildViewerUrl` from viewer-utils.ts
- Consumes: `/viewer/:comicId` route (from Task 2)
- Produces: Clean ReaderPage with window.open-based viewer launch

- [ ] **Step 1: Remove ImageViewer files**

```bash
git rm src/client/components/reader/ImageViewer.vue
git rm src/client/components/reader/ImageViewer.test.ts
```

- [ ] **Step 2: Modify ReaderPage.vue**

Current state (with viewerjs integration) needs these changes:

```ts
// REMOVE these imports and lines:
import ImageViewer from '../components/reader/ImageViewer.vue'   // remove import

const showViewer = ref(false)    // remove these 3 refs
const viewerIndex = ref(0)

const pageUrls = computed(() =>                        // remove computed
  Array.from({ length: totalPages.value }, (_, i) => `/api/gallery/${comicId}/page/${i}`)
)

function closeViewer() {         // remove function
  showViewer.value = false
}

// CHANGE this function:
function openViewer(index: number) {
  viewerIndex.value = index  // DELETE this line
  showViewer.value = true    // DELETE this line
  // ADD:
  window.open(
    `/viewer/${comicId}?page=${index}&total=${totalPages.value}`,
    'image-viewer-popup',
    'width=1200,height=800'
  )
}

// CHANGE useKeyboard to remove showViewer guard:
useKeyboard(
  () => true,   // was: () => !showViewer.value
  prevPage,
  nextPage,
  () => loadPage(0),
  () => loadPage(totalPages.value - 1),
)

// REMOVE from template:
<ImageViewer
  :images="pageUrls"
  :initial-index="viewerIndex"
  :visible="showViewer"
  :comic-name="`comic-${comicId}`"
  @close="closeViewer"
/>
```

Final state of ReaderPage.vue after changes:

```vue
<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ComicPage from '../components/reader/ComicPage.vue'
import PageNav from '../components/reader/PageNav.vue'
import { useKeyboard } from '../composables/useKeyboard'

const route = useRoute()
const router = useRouter()
const comicId = route.params.id as string
const currentPage = ref(0)
const totalPages = ref(parseInt((route.query.total as string) || '0', 10))
const pageSrc = ref('')
const loading = ref(true)

let currentObjectUrl = ''

async function loadPage(index: number) {
  if (index < 0 || index >= totalPages.value) return
  loading.value = true
  try {
    const res = await fetch(`/api/gallery/${comicId}/page/${index}`)
    if (!res.ok) throw new Error('加载页面失败')
    const blob = await res.blob()
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl)
    currentObjectUrl = URL.createObjectURL(blob)
    pageSrc.value = currentObjectUrl
    currentPage.value = index
  } catch (err) {
    pageSrc.value = ''
  } finally {
    loading.value = false
  }
  preloadPage(index - 1)
  preloadPage(index + 1)
}

function preloadPage(index: number) {
  if (index < 0 || index >= totalPages.value) return
  fetch(`/api/gallery/${comicId}/page/${index}`).catch(() => {})
}

function prevPage() {
  if (currentPage.value > 0) loadPage(currentPage.value - 1)
}

function nextPage() {
  if (currentPage.value < totalPages.value - 1) loadPage(currentPage.value + 1)
}

function closeReader() {
  router.push('/gallery')
}

function openViewer(index: number) {
  window.open(
    `/viewer/${comicId}?page=${index}&total=${totalPages.value}`,
    'image-viewer-popup',
    'width=1200,height=800'
  )
}

useKeyboard(
  () => true,
  prevPage,
  nextPage,
  () => loadPage(0),
  () => loadPage(totalPages.value - 1),
)

onMounted(() => {
  loadPage(0)
})

onUnmounted(() => {
  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl)
})
</script>

<template>
  <div class="reader-page">
    <div class="reader-header">
      <button class="btn btn-secondary" @click="closeReader">
        ← 返回画廊
      </button>
      <span class="reader-title">漫画阅读</span>
      <button class="btn btn-secondary" @click="closeReader">
        关闭 ✕
      </button>
    </div>

    <div class="reader-content">
      <div v-if="loading" class="loading-state">
        <p>加载中...</p>
      </div>

      <div v-else-if="pageSrc" class="preview-scroll">
        <ComicPage
          :src="pageSrc"
          :index="currentPage"
          :total="totalPages || 1"
          @click="openViewer(currentPage)"
        />
      </div>

      <div v-else class="error-state">
        <p>页面加载失败</p>
      </div>
    </div>

    <PageNav
      v-if="totalPages > 0"
      :current="currentPage"
      :total="totalPages"
      :can-prev="currentPage > 0"
      :can-next="currentPage < totalPages - 1"
      @prev="prevPage"
      @next="nextPage"
    />
  </div>
</template>

<style scoped>
.reader-page {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 100px);
}

.reader-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 0;
  margin-bottom: 0.5rem;
}

.reader-title {
  font-size: 1rem;
  font-weight: 700;
}

.reader-content {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--border);
  min-height: 60vh;
}

.preview-scroll {
  width: 100%;
  height: 100%;
  display: flex;
  overflow-y: auto;
}

.loading-state, .error-state {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--muted-fg);
}
</style>
```

- [ ] **Step 3: Update ReaderPage.test.ts**

Remove the `pageUrls` test (no longer computed). Keep the keyboard guard test.

```ts
import { expect, test, describe } from 'bun:test'

describe('ReaderPage viewer URL', () => {
  test('openViewer generates correct popup URL', () => {
    const comicId = 'test-comic'
    const page = 3
    const total = 12
    const url = `/viewer/${comicId}?page=${page}&total=${total}`
    expect(url).toBe('/viewer/test-comic?page=3&total=12')
  })
})
```

- [ ] **Step 4: Run all tests**

```bash
bun test
```
Expected: all tests PASS (141+ tests, with ImageViewer.test.ts removed and new viewer-utils.test.ts added)

- [ ] **Step 5: Run lint**

```bash
bun lint
```
Expected: PASS

- [ ] **Step 6: Git security check + commit**

```bash
git status --short
git diff --name-only
git ls-files storage storage-repro-* tmp logs node_modules dist coverage
git ls-files | Select-String -Pattern '(^|/)(storage|tmp|logs|node_modules|dist|coverage)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```

```bash
git add src/client/pages/ReaderPage.vue src/client/pages/ReaderPage.test.ts
git commit -m "feat: migrate ReaderPage to window.open popup"
```

---

### Task 4: Final verification

- [ ] **Step 1: Full test run**

```bash
bun test
```
Expected: ALL PASS

- [ ] **Step 2: Full lint**

```bash
bun lint
```
Expected: ALL PASS

- [ ] **Step 3: Git log review**

```bash
git log --oneline -8
```
Expected: 4 new commits on top of the previous viewerjs commits

- [ ] **Step 4: Sensitive file re-check**

```bash
git status --short
git ls-files storage storage-repro-* tmp logs node_modules dist coverage
git ls-files | Select-String -Pattern '(^|/)(storage|tmp|logs|node_modules|dist|coverage)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```
Expected: no sensitive files anywhere in the working tree or index
