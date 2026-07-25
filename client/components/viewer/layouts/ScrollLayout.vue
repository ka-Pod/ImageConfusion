<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick, type Ref } from 'vue'
import { useZoomPan } from '../composables/useZoomPan'

const props = defineProps<{
  pageUrl: (index: number) => string
  totalPages: number
  currentPage: number
  scrollGap: number
  scrollDisplayMode: 'single' | 'multi'
  zoomMode: boolean
}>()

const emit = defineEmits<{
  'update:currentPage': [value: number]
}>()

const scrollContainer = ref<HTMLElement | null>(null)

// useZoomPan for transform-based zoom
const { zoomLevel, handleWheel: zoomWheel, handleDblClick, resetZoom,
        handleTouchStart, handleTouchMove, handleTouchEnd } =
  useZoomPan({ zoomTarget: scrollContainer, zoomMode: 'transform' })

// Cache for page positions (avoids querySelectorAll per scroll frame)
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

function pageStyles(i: number) {
  const isSingle = props.scrollDisplayMode === 'single'
  const marginBottom = isSingle && i < props.totalPages ? '-80px' : props.scrollGap + 'px'
  return {
    marginBottom,
    ...(props.zoomMode ? {
      transform: `scale(${zoomLevel.value})`,
      transformOrigin: '50% 50%',
    } : {}),
  }
}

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
    if (positionsDirty) updatePagePositions()
    const container = scrollContainer.value
    const scrollCenter = container.scrollTop + container.clientHeight / 2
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
function handleWheel(e: WheelEvent) {
  if (e.shiftKey) {
    // Shift+wheel always zooms
    e.preventDefault()
    zoomWheel(e)
  } else if (props.zoomMode) {
    e.preventDefault()
    zoomWheel(e)
  } else {
    // Normal scroll
    onScrollThrottled()
  }
}

watch(() => props.zoomMode, () => {
  resetZoom()
})

watch(() => props.scrollDisplayMode, () => {
  resetZoom()
  if (scrollContainer.value) scrollContainer.value.scrollTop = 0
})

// Watch totalPages for changes (dynamic growth)
watch(() => props.totalPages, async () => {
  positionsDirty = true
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
  updatePagePositions()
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
        positionsDirty = true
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
    :class="{ 'scroll-container--single': scrollDisplayMode === 'single' }"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
    @touchstart="handleTouchStart"
    @touchmove="handleTouchMove"
    @touchend="handleTouchEnd"
  >
    <div
      v-for="i in totalPages"
      :key="i"
      :data-page-index="i - 1"
      class="scroll-page"
      :class="{
        'scroll-page--single': scrollDisplayMode === 'single',
        'scroll-page--zoomed': zoomMode
      }"
      :style="pageStyles(i)"
    >
      <img
        :ref="(el: any) => setImgRef(el as HTMLImageElement | null, i - 1)"
        :src="pageUrl(i - 1)"
        :alt="`Page ${i}`"
        class="scroll-image"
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

.scroll-container--single {
  scroll-snap-type: y proximity;
}

.scroll-page {
  width: 100%;
  max-width: 900px;
  margin: 0 auto;
}

.scroll-page--single {
  height: calc(100vh - 52px);
  scroll-snap-align: start;
  display: flex;
  align-items: center;
  justify-content: center;
}

.scroll-page--single:last-child {
  margin-bottom: 0;
}

.scroll-page--single .scroll-image {
  aspect-ratio: auto;
  max-height: calc(100vh - 52px);
  width: auto;
  max-width: 100%;
  object-fit: contain;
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
