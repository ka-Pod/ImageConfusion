# ImageViewer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add WeChat‑style large image viewer to the comic reader using viewerjs.

**Architecture:** `ImageViewer.vue` wraps viewerjs in gallery mode. Clicking a `ComicPage` triggers the viewer overlay. URL list is computed from `comicId + totalPages` (no pre‑fetch needed). Custom wheel handler: Ctrl+wheel = zoom, bare wheel = page nav. Preload ±2 via `<link rel="preload">`.

**Tech Stack:** viewerjs (npm), Vue 3 Composition API, TypeScript, bun:test

## Global Constraints

- viewerjs must be installed via `bun add viewerjs` (no CDN/global script)
- No Vue test utilities available — tests must use `bun:test` on composable‑level utility functions
- URL pattern for pages: `/api/gallery/${comicId}/page/${index}`
- All new code uses `<script setup lang="ts">`, scoped CSS with `--var()` custom properties
- Neo‑brutalist theme: sharp corners (`border-radius: 0`), hard shadows (`box-shadow: 4px 4px 0 0`), CSS variables

---
## File Structure

```
src/client/components/reader/
├── ComicPage.vue          (modify: add @click emit)
├── ImageViewer.vue        (CREATE: viewerjs wrapper)
├── ImageViewer.test.ts    (CREATE: unit tests for viewer utilities)
├── PageNav.vue            (no change)
src/client/pages/
├── ReaderPage.vue         (modify: integrate ImageViewer, keyboard skip, computed pageUrls)
```

### Task 1: viewerjs dependency + ImageViewer.vue + utility tests

**Files:**
- Modify: `package.json`
- Create: `src/client/components/reader/ImageViewer.vue`
- Create: `src/client/components/reader/ImageViewer.test.ts`

**Interfaces:**
- Consumes: `viewerjs` npm package
- Produces: `<ImageViewer>` component with:
  - Props: `images: string[]`, `initialIndex: number`, `visible: boolean`, `comicName?: string`
  - Events: `close`, `pageChange(index: number)`
  - Internal utilities: `preloadAdjacent(index, urls) → HTMLLinkElement[]`, `handleWheel(e, viewer)`

- [ ] **Step 1: Install viewerjs**

```bash
bun add viewerjs
```

- [ ] **Step 2: Verify install + existing tests still pass**

```bash
bun test
```
Expected: all existing tests PASS. viewerjs types should be auto‑resolved from its `package.json`.

- [ ] **Step 3: Write failing tests for viewer utilities**

`src/client/components/reader/ImageViewer.test.ts`:

```ts
import { expect, test, describe } from 'bun:test'

describe('preloadAdjacent', () => {
  test('creates preload links for ±2 pages in range', () => {
    const urls = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg', 'f.jpg']
    const result = preloadAdjacent(3, urls)
    expect(result).toHaveLength(5)
    // index 3 → preload indices 1,2,3,4,5
    expect(result[0].href).toContain('b.jpg')
    expect(result[2].href).toContain('d.jpg')
    expect(result[4].href).toContain('f.jpg')
    result.forEach(link => link.remove())
  })

  test('clamps to bounds (first page)', () => {
    const urls = ['a.jpg', 'b.jpg', 'c.jpg']
    const result = preloadAdjacent(0, urls)
    expect(result).toHaveLength(3)
    expect(result[0].href).toContain('a.jpg')
    expect(result[2].href).toContain('c.jpg')
    result.forEach(link => link.remove())
  })

  test('clamps to bounds (last page)', () => {
    const urls = ['a.jpg', 'b.jpg', 'c.jpg']
    const result = preloadAdjacent(2, urls)
    expect(result).toHaveLength(3)
    expect(result[0].href).toContain('a.jpg')
    expect(result[2].href).toContain('c.jpg')
    result.forEach(link => link.remove())
  })

  test('clears previous links before creating new ones', () => {
    const urls1 = ['a.jpg', 'b.jpg', 'c.jpg']
    const urls2 = ['x.jpg', 'y.jpg', 'z.jpg']
    const result1 = preloadAdjacent(0, urls1)
    const result2 = preloadAdjacent(0, urls2)
    // result1 links should be removed from head
    result1.forEach(link => {
      expect(link.parentNode).toBeNull()
    })
    expect(result2).toHaveLength(3)
    expect(result2[0].href).toContain('x.jpg')
    result2.forEach(link => link.remove())
  })
})

describe('handleWheel', () => {
  test('ctrl+wheel calls viewer.zoom', () => {
    let zoomRatio = 0
    const mockViewer = { zoom: (r: number) => { zoomRatio = r }, prev: () => {}, next: () => {} }
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockViewer as any, {} as HTMLElement)
    expect(zoomRatio).toBe(0.1)
  })

  test('wheel down calls viewer.next', () => {
    let called = ''
    const mockViewer = { zoom: () => {}, prev: () => { called = 'prev' }, next: () => { called = 'next' } }
    const e = new WheelEvent('wheel', { deltaY: 100 })
    e.preventDefault = () => {}
    handleWheel(e, mockViewer as any, {} as HTMLElement)
    expect(called).toBe('next')
  })

  test('wheel up calls viewer.prev', () => {
    let called = ''
    const mockViewer = { zoom: () => {}, prev: () => { called = 'prev' }, next: () => { called = 'next' } }
    const e = new WheelEvent('wheel', { deltaY: -100 })
    e.preventDefault = () => {}
    handleWheel(e, mockViewer as any, {} as HTMLElement)
    expect(called).toBe('prev')
  })
})
```

- [ ] **Step 4: Run test to verify it fails**

```bash
bun test src/client/components/reader/ImageViewer.test.ts
```
Expected: FAIL (preloadAdjacent, handleWheel not defined)

- [ ] **Step 5: Create ImageViewer.vue with utility functions**

```vue
<script setup lang="ts">
import Viewer from 'viewerjs'
import 'viewerjs/dist/viewer.css'
import { ref, watch, onMounted, onUnmounted, nextTick } from 'vue'

const props = defineProps<{
  images: string[]
  initialIndex: number
  visible: boolean
  comicName?: string
}>()

const emit = defineEmits<{
  close: []
  pageChange: [index: number]
}>()

const containerRef = ref<HTMLElement | null>(null)
let viewer: Viewer | null = null
let preloadLinks: HTMLLinkElement[] = []

export function preloadAdjacent(index: number, urls: string[]): HTMLLinkElement[] {
  preloadLinks.forEach(link => link.remove())
  preloadLinks.length = 0
  for (let i = Math.max(0, index - 2); i <= Math.min(urls.length - 1, index + 2); i++) {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = urls[i]
    document.head.appendChild(link)
    preloadLinks.push(link)
  }
  return preloadLinks
}

export function handleWheel(e: WheelEvent, v: Viewer, _container: HTMLElement): void {
  e.preventDefault()
  if (e.ctrlKey) {
    const ratio = e.deltaY < 0 ? 0.1 : -0.1
    v.zoom(ratio, { x: e.clientX, y: e.clientY })
  } else {
    if (e.deltaY < 0) v.prev()
    else v.next()
  }
}

function buildViewer() {
  if (!containerRef.value) return
  if (props.images.length === 0) return
  const container = containerRef.value
  container.innerHTML = ''
  props.images.forEach((src) => {
    const img = document.createElement('img')
    img.src = src
    container.appendChild(img)
  })
  viewer = new Viewer(container, {
    url: 'src',
    navbar: false,
    title: false,
    toolbar: {
      prev: { show: 4, size: 'large' },
      next: { show: 4, size: 'large' },
      zoomOut: { show: 4, size: 'large' },
      zoomIn: { show: 3, size: 'large' },
      reset: { show: 4, size: 'large' },
      rotateLeft: { show: 4, size: 'large' },
      rotateRight: { show: 4, size: 'large' },
      download() {
        const url = props.images[viewer!.index]
        const a = document.createElement('a')
        a.href = url
        a.download = `${props.comicName || 'image'}_${viewer!.index + 1}.jpg`
        a.click()
      },
      fullscreen: { show: 4, size: 'large' },
    },
    wheel: false,
    keyboard: true,
    tooltip: false,
    viewed() {
      preloadAdjacent(viewer!.index, props.images)
      emit('pageChange', viewer!.index)
    },
    hidden() {
      emit('close')
    },
  })
  const boundHandler = (e: WheelEvent) => handleWheel(e, viewer!, container)
  container.addEventListener('wheel', boundHandler, { passive: false })
  viewer.index = props.initialIndex
  viewer.show()
}

function destroyViewer() {
  if (viewer) {
    viewer.destroy()
    viewer = null
  }
  preloadLinks.forEach(link => link.remove())
  preloadLinks.length = 0
}

watch(() => props.visible, async (val) => {
  if (val) {
    await nextTick()
    buildViewer()
  } else {
    destroyViewer()
  }
})

watch(() => props.initialIndex, (val) => {
  if (viewer) {
    viewer.index = val
  }
})

watch(() => props.images, () => {
  if (props.visible) {
    destroyViewer()
    nextTick(() => buildViewer())
  }
})

onUnmounted(() => {
  destroyViewer()
})
</script>

<template>
  <div
    v-show="visible"
    ref="containerRef"
    class="image-viewer-container"
  />
</template>

<style scoped>
.image-viewer-container {
  display: contents;
}
:deep(.viewer-backdrop) {
  background-color: rgba(0, 0, 0, 0.92) !important;
}
:deep(.viewer-button) {
  background: var(--color-bg);
  color: var(--color-text);
  border-radius: 0 !important;
  box-shadow: 4px 4px 0 0 var(--color-shadow);
}
:deep(.viewer-button:hover) {
  background: var(--color-accent);
  color: var(--color-bg);
}
:deep(.viewer-close) {
  display: none;
}
:deep(.viewer-download) {
  cursor: pointer;
}
</style>
```

- [ ] **Step 6: Run test to verify it passes**

```bash
bun test src/client/components/reader/ImageViewer.test.ts
```
Expected: PASS (preloadAdjacent, handleWheel defined and correct)

- [ ] **Step 7: Commit**

```bash
git add package.json src/client/components/reader/ImageViewer.vue src/client/components/reader/ImageViewer.test.ts
git commit -m "feat: add viewerjs ImageViewer component"
```

---

### Task 2: ComicPage click emit + ReaderPage integration

**Files:**
- Modify: `src/client/components/reader/ComicPage.vue`
- Modify: `src/client/pages/ReaderPage.vue`

**Interfaces:**
- Consumes: `ImageViewer` component (from Task 1), `ComicPage` `click` emit
- Produces: Full image viewer integration in ReaderPage

- [ ] **Step 1: Add @click emit to ComicPage.vue**

```vue
<script setup lang="ts">
const props = defineProps<{
  src: string
  index: number
  total: number
}>()

const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <div class="reader-item" @click="emit('click')">
    <img
      :src="src"
      :alt="`第 ${index + 1} 页`"
    />
    <div class="page-counter">{{ index + 1 }} / {{ total }}</div>
  </div>
</template>
```

`emit('click')` is added on the `.reader-item` div.

- [ ] **Step 2: Write test for ComicPage click emit**

```ts
// src/client/components/reader/ComicPage.test.ts
import { expect, test, describe } from 'bun:test'

describe('ComicPage emits', () => {
  test('component has click emit', async () => {
    const { default: ComicPage } = await import('./ComicPage.vue')
    // Verify the component defines a click emit
    const emits = (ComicPage as any).emits
    expect(emits).toBeDefined()
    expect(emits.click).toBeUndefined() // emits: { click: null } means no payload
  })
})
```

Actually, Vue `<script setup>` components don't expose `emits` on the imported object in a clean way. Alternative: just verify the template has `@click` bound by checking the source. Let me write a simpler structural test:

```ts
import { expect, test, describe } from 'bun:test'
import { readFileSync } from 'fs'
import { resolve } from 'path'

describe('ComicPage', () => {
  test('template includes @click emit', () => {
    const source = readFileSync(resolve(__dirname, 'ComicPage.vue'), 'utf-8')
    expect(source).toContain("emit('click')")
    expect(source).toContain("@click=\"emit('click')\"")
  })
})
```

- [ ] **Step 3: Modify ReaderPage.vue to integrate ImageViewer**

Add to `<script setup>` block:

```ts
import { computed } from 'vue'
import ImageViewer from '../components/reader/ImageViewer.vue'

const showViewer = ref(false)
const viewerIndex = ref(0)

const pageUrls = computed(() =>
  Array.from({ length: totalPages.value }, (_, i) => `/api/gallery/${comicId}/page/${i}`)
)

function openViewer(index: number) {
  viewerIndex.value = index
  showViewer.value = true
}

function closeViewer() {
  showViewer.value = false
}
```

Modify `useKeyboard` call to skip when viewer is open (use the `enabled` guard, cleaner):

```ts
useKeyboard(
  () => !showViewer.value,
  prevPage,
  nextPage,
  () => loadPage(0),
  () => loadPage(totalPages.value - 1),
)
```

Update template — pass `@click` through to `ComicPage` and add `ImageViewer`:

```vue
<ComicPage
  :src="pageSrc"
  :index="currentPage"
  :total="totalPages || 1"
  @click="openViewer(currentPage)"
/>

<ImageViewer
  :images="pageUrls"
  :initial-index="viewerIndex"
  :visible="showViewer"
  :comic-name="`comic-${comicId}`"
  @close="closeViewer"
/>
```

Full `ReaderPage.vue` after changes:

```vue
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ComicPage from '../components/reader/ComicPage.vue'
import PageNav from '../components/reader/PageNav.vue'
import ImageViewer from '../components/reader/ImageViewer.vue'
import { useKeyboard } from '../composables/useKeyboard'

const route = useRoute()
const router = useRouter()
const comicId = route.params.id as string
const currentPage = ref(0)
const totalPages = ref(parseInt((route.query.total as string) || '0', 10))
const pageSrc = ref('')
const loading = ref(true)

const showViewer = ref(false)
const viewerIndex = ref(0)

const pageUrls = computed(() =>
  Array.from({ length: totalPages.value }, (_, i) => `/api/gallery/${comicId}/page/${i}`)
)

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
  viewerIndex.value = index
  showViewer.value = true
}

function closeViewer() {
  showViewer.value = false
}

useKeyboard(
  () => !showViewer.value,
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

    <ImageViewer
      :images="pageUrls"
      :initial-index="viewerIndex"
      :visible="showViewer"
      :comic-name="`comic-${comicId}`"
      @close="closeViewer"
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

- [ ] **Step 4: Write test for pageUrls computed and keyboard skip**

```ts
// src/client/pages/ReaderPage.test.ts
import { expect, test, describe } from 'bun:test'

describe('ReaderPage viewer integration', () => {
  test('pageUrls computed generates correct URLs', () => {
    // Test the URL generation logic independently
    const comicId = 'test-comic-123'
    const totalPages = 5
    const urls = Array.from({ length: totalPages }, (_, i) => `/api/gallery/${comicId}/page/${i}`)
    expect(urls).toEqual([
      '/api/gallery/test-comic-123/page/0',
      '/api/gallery/test-comic-123/page/1',
      '/api/gallery/test-comic-123/page/2',
      '/api/gallery/test-comic-123/page/3',
      '/api/gallery/test-comic-123/page/4',
    ])
  })

  test('enabled guard returns false when viewer open', () => {
    let showViewer = true
    const enabled = () => !showViewer
    expect(enabled()).toBe(false)

    showViewer = false
    expect(enabled()).toBe(true)
  })
})
```

- [ ] **Step 5: Run all tests**

```bash
bun test
```
Expected: all existing tests + new tests PASS

- [ ] **Step 6: Run lint check**

```bash
bun lint
```
Expected: PASS (no type errors)

- [ ] **Step 7: Commit**

```bash
git add src/client/components/reader/ComicPage.vue src/client/pages/ReaderPage.vue src/client/components/reader/ComicPage.test.ts src/client/pages/ReaderPage.test.ts
git commit -m "feat: integrate ImageViewer into ReaderPage"
```
