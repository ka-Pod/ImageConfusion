<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import PhotoSwipe from 'photoswipe'
import 'photoswipe/dist/photoswipe.css'

const props = defineProps<{
  comicId: string
  startPage: number
  totalPages: number
  mode: 'single' | 'scroll' | 'double'
}>()

const emit = defineEmits<{ close: [] }>()

// ── Shared state ──

const currentPage = ref(props.startPage)
const scrollContainer = ref<HTMLElement | null>(null)
const loadedImages = ref(new Set<number>())

function loadRange(from: number, to: number) {
  const next = new Set(loadedImages.value)
  for (let i = Math.max(0, from); i <= Math.min(props.totalPages - 1, to); i++) {
    next.add(i)
  }
  loadedImages.value = next
}

function pageUrl(index: number): string {
  return `/api/gallery/${props.comicId}/page/${index}`
}

// ── Single mode (PhotoSwipe) ──

const items = computed(() =>
  Array.from({ length: props.totalPages }, (_, i) => ({
    src: pageUrl(i),
    w: 0,
    h: 0,
  }))
)

let pswp: PhotoSwipe | null = null
let intentionalClose = false

async function loadImageDimensions() {
  await Promise.all(
    items.value.map(
      item =>
        new Promise<void>(resolve => {
          const img = new Image()
          img.onload = () => {
            item.w = img.naturalWidth
            item.h = img.naturalHeight
            resolve()
          }
          img.onerror = () => {
            item.w = 1
            item.h = 1
            resolve()
          }
          img.src = item.src
        })
    )
  )
}

function initPhotoSwipe() {
  if (pswp) {
    pswp.destroy()
    pswp = null
  }

  pswp = new PhotoSwipe({
    dataSource: items.value,
    index: currentPage.value,
    bgOpacity: 1,
    showHideAnimationType: 'fade',
    wheelToZoom: true,
    pinchToClose: false,
    closeOnVerticalDrag: false,
    clickToCloseNonZoomable: false,
    preload: [2, 2],
  })

  pswp.on('change', () => {
    currentPage.value = pswp!.currIndex
  })

  pswp.on('close', () => {
    emit('close')
  })

  pswp.init()

  const origClose = pswp.close.bind(pswp)
  pswp.close = () => {
    if (intentionalClose) origClose()
  }
}

// ── Double mode (two-page spread) ──

const spreads = computed(() => {
  const result: number[][] = []
  for (let i = 0; i < props.totalPages; i += 2) {
    const pair = [i]
    if (i + 1 < props.totalPages) pair.push(i + 1)
    result.push(pair)
  }
  return result
})

function goToSpread(index: number) {
  if (index < 0 || index >= spreads.value.length) return
  currentPage.value = spreads.value[index][0]
}

function prevSpread() {
  goToSpread(Math.floor(currentPage.value / 2) - 1)
}

function nextSpread() {
  goToSpread(Math.floor(currentPage.value / 2) + 1)
}

function onDoubleClick(e: MouseEvent) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    prevSpread()
  } else {
    nextSpread()
  }
}

function loadSpreadImages() {
  const idx = Math.floor(currentPage.value / 2)
  const newSet = new Set<number>()
  if (spreads.value[idx]) {
    spreads.value[idx].forEach(i => newSet.add(i))
  }
  for (const adj of [idx - 1, idx + 1]) {
    if (adj >= 0 && adj < spreads.value.length && spreads.value[adj]) {
      spreads.value[adj].forEach(i => newSet.add(i))
    }
  }
  loadedImages.value = newSet
}

// ── Scroll mode (IntersectionObserver) ──

let scrollObserver: IntersectionObserver | null = null
let scrollRAF: number | null = null

function onIntersect(entries: IntersectionObserverEntry[]) {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      const idx = parseInt(entry.target.getAttribute('data-page-index') || '', 10)
      if (!isNaN(idx)) loadRange(idx - 2, idx + 2)
    }
  }
}

function onScrollModeScroll() {
  if (scrollRAF) return
  scrollRAF = requestAnimationFrame(() => {
    scrollRAF = null
    if (!scrollContainer.value) return
    const container = scrollContainer.value
    const center = container.scrollTop + container.clientHeight / 2
    const pages = container.querySelectorAll('[data-page-index]')
    let closestIdx = currentPage.value
    let closestDist = Infinity
    pages.forEach(el => {
      const htmlEl = el as HTMLElement
      const idx = parseInt(htmlEl.getAttribute('data-page-index') || '', 10)
      const elCenter = htmlEl.offsetTop + htmlEl.offsetHeight / 2
      const dist = Math.abs(elCenter - center)
      if (dist < closestDist) {
        closestDist = dist
        closestIdx = idx
      }
    })
    currentPage.value = closestIdx
  })
}

function setupScrollObserver() {
  if (scrollObserver) scrollObserver.disconnect()
  scrollObserver = new IntersectionObserver(onIntersect, { rootMargin: '300px' })
  if (scrollContainer.value) {
    scrollContainer.value.querySelectorAll('[data-page-index]').forEach(el =>
      scrollObserver!.observe(el)
    )
  }
}

// ── Keyboard ──

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    intentionalClose = true
    if (pswp) pswp.close()
    else emit('close')
    return
  }
  if (props.mode === 'double') {
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      prevSpread()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      nextSpread()
    }
  }
}

function closeViewer() {
  intentionalClose = true
  if (pswp) pswp.close()
  else emit('close')
}

// ── Watch ──

watch(currentPage, () => {
  if (props.mode === 'double') {
    loadSpreadImages()
  }
})

// ── Lifecycle ──

onMounted(async () => {
  loadRange(props.startPage - 2, props.startPage + 2)

  if (props.mode === 'single') {
    await loadImageDimensions()
    initPhotoSwipe()
  } else if (props.mode === 'scroll') {
    await nextTick()
    setupScrollObserver()
  } else if (props.mode === 'double') {
    loadSpreadImages()
  }

  document.addEventListener('keydown', onKeyDown, true)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeyDown, true)
  if (pswp) {
    pswp.destroy()
    pswp = null
  }
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }
})
</script>

<template>
  <div class="viewer-content" :class="`mode-${mode}`">
    <!-- Single mode: PhotoSwipe managed in script, template is backdrop -->
    <div v-if="mode === 'single'" class="single-view" />

    <!-- Scroll mode: vertical continuous layout -->
    <div
      v-else-if="mode === 'scroll'"
      ref="scrollContainer"
      class="scroll-view"
      @scroll="onScrollModeScroll"
    >
      <div
        v-for="i in totalPages"
        :key="i"
        :data-page-index="i - 1"
        class="scroll-page"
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

    <!-- Double mode: two-page spread -->
    <div v-else-if="mode === 'double'" class="double-view">
      <div
        v-for="(spread, sIdx) in spreads"
        :key="sIdx"
        class="double-spread"
        :class="{ active: sIdx === Math.floor(currentPage / 2) }"
        @click="onDoubleClick"
      >
        <div
          v-for="pageIdx in spread"
          :key="pageIdx"
          class="double-page"
        >
          <img
            v-if="loadedImages.has(pageIdx)"
            :src="pageUrl(pageIdx)"
            :alt="`Page ${pageIdx + 1}`"
            class="double-img"
          />
          <div v-else class="page-placeholder" />
        </div>
      </div>
    </div>

    <!-- Shared toolbar -->
    <div class="viewer-toolbar">
      <button class="toolbar-btn" @click="closeViewer">&#10005;</button>
      <span class="page-indicator">{{ currentPage + 1 }} / {{ totalPages }}</span>
    </div>
  </div>
</template>

<style scoped>
.viewer-content {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 1;
}

.viewer-content.mode-scroll {
  background: var(--bg, #fafafa);
}

/* ── Single mode ── */

.single-view {
  width: 100%;
  height: 100%;
}

/* ── Scroll mode ── */

.scroll-view {
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 60px;
  padding-bottom: 24px;
}

.scroll-page {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
}

.scroll-img {
  width: 100%;
  height: auto;
  display: block;
}

.scroll-placeholder {
  width: 100%;
  height: 200px;
  background: var(--muted, #e8edf2);
}

/* ── Double mode ── */

.double-view {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding-top: 60px;
  padding-bottom: 24px;
}

.double-spread {
  display: none;
  flex-direction: row;
  gap: 4px;
  max-width: 98vw;
  max-height: 90vh;
  cursor: pointer;
  position: relative;
}

.double-spread.active {
  display: flex;
}

.double-page {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.double-img {
  max-width: 100%;
  max-height: 80vh;
  object-fit: contain;
}

.page-placeholder {
  width: 400px;
  height: 500px;
  background: #222;
}

/* ── Toolbar ── */

.viewer-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 24px;
  background: var(--bg, #fafafa);
  border-bottom: 2px solid var(--border, #1b1b2f);
  box-shadow: 0 4px 0 0 var(--border, #1b1b2f);
}

.page-indicator {
  flex: 1;
  text-align: center;
  font-size: 1rem;
  font-weight: 700;
}

.toolbar-btn {
  background: transparent;
  border: 2px solid var(--border, #1b1b2f);
  color: var(--fg, #1b1b2f);
  font-size: 1.2rem;
  padding: 6px 14px;
  cursor: pointer;
  border-radius: 0;
  font-weight: 700;
}

.toolbar-btn:hover {
  background: var(--accent, #4a6fa5);
  color: var(--bg, #fafafa);
}
</style>
