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
  'toolbarVisible': [value: boolean]
}>()

const scrollContainer = ref<HTMLElement | null>(null)

// useZoomPan for transform-based zoom
const { zoomLevel, handleWheel: zoomWheel, handleDblClick, resetZoom,
        handleTouchStart, handleTouchMove, handleTouchEnd, lastTransformOrigin } =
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

function updateSnapBehavior() {
  if (!scrollContainer.value || props.scrollDisplayMode !== 'single') return
  const vh = scrollContainer.value.clientHeight
  const cards = scrollContainer.value.querySelectorAll<HTMLElement>('.scroll-page--single')
  cards.forEach(card => {
    const snap = card.offsetHeight > vh ? 'none' : 'center'
    card.style.scrollSnapAlign = snap
  })
}

function pageStyles(i: number) {
  const isSingle = props.scrollDisplayMode === 'single'
  const marginBottom = !isSingle && i < props.totalPages ? props.scrollGap + 'px' : undefined
  return {
    ...(marginBottom !== undefined ? { marginBottom } : {}),
    ...(props.zoomMode ? {
      transform: `scale(${zoomLevel.value})`,
      transformOrigin: `${lastTransformOrigin.value.x}% ${lastTransformOrigin.value.y}%`,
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

// Flag to distinguish scroll-initiated page changes from external (keyboard, programmatic)
let fromScroll = false
let lastScrollTop = 0

function onScrollThrottled() {
  cancelAnimationFrame(scrollRafId)
  scrollRafId = requestAnimationFrame(() => {
    if (!scrollContainer.value) return
    if (positionsDirty) updatePagePositions()
    const container = scrollContainer.value
    const st = container.scrollTop

    // Toolbar hide/show on scroll direction (single-page mode)
    if (st > lastScrollTop) emit('toolbarVisible', false)
    else if (st < lastScrollTop) emit('toolbarVisible', true)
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
    if (Math.abs(closestIdx - lastReconciledCenter) > 1) {
      reconcileImages(closestIdx)
      lastReconciledCenter = closestIdx
    }
    fromScroll = true
    emit('update:currentPage', closestIdx)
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
  if (props.zoomMode) {
    e.preventDefault()
    zoomWheel(e)
  } else {
    // Normal scroll — do nothing, let browser handle it
    onScrollThrottled()
  }
}

function scrollToPage(index: number) {
  if (!scrollContainer.value) return
  if (positionsDirty) updatePagePositions()
  const pos = pagePositions.find(p => p.index === index)
  if (pos) {
    scrollContainer.value.scrollTop = pos.top
  }
}

watch(() => props.zoomMode, () => {
  resetZoom()
})

watch(() => props.scrollDisplayMode, () => {
  resetZoom()
  positionsDirty = true
  nextTick(() => {
    updatePagePositions()
    updateSnapBehavior()
    scrollToPage(props.currentPage)
  })
})

// External page changes (keyboard, programmatic) → scroll to page
watch(() => props.currentPage, (newPage) => {
  if (fromScroll) {
    fromScroll = false
    return
  }
  scrollToPage(newPage)
  reconcileImages(newPage)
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

// ResizeObserver for snap behavior on window resize
let resizeObserver: ResizeObserver | null = null

onMounted(async () => {
  await nextTick()
  setupObserver()
  setupMutationObserver()
  reconcileImages(0)
  updatePagePositions()
  updateSnapBehavior()
  if (scrollContainer.value) {
    resizeObserver = new ResizeObserver(() => updateSnapBehavior())
    resizeObserver.observe(scrollContainer.value)
  }
})

onUnmounted(() => {
  observer?.disconnect()
  mutationObserver?.disconnect()
  resizeObserver?.disconnect()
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
        updateSnapBehavior()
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
  scroll-snap-align: center;
  width: 100%;
  background: #000;
}

.scroll-page--single + .scroll-page--single {
  margin-top: 8px;
}

.scroll-page--single .scroll-image {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  user-select: none;
  -webkit-user-drag: none;
}

.scroll-image {
  max-width: 100%;
  max-height: calc(100vh - 52px);
  display: block;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
}
</style>
