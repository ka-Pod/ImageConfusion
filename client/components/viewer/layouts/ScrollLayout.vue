<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue'

const props = defineProps<{
  pageUrl: (index: number) => string
  totalPages: number
  currentPage: number
  scrollGap: number
  scrollDisplayMode: 'single' | 'multi'
}>()

const emit = defineEmits<{
  'update:currentPage': [value: number]
  'toolbarVisible': [value: boolean]
}>()

const scrollContainer = ref<HTMLElement | null>(null)

// mahIndex-style zoom state
let zoomLevel = 1
const isZoomed = ref(false)
let zoomTimer: ReturnType<typeof setTimeout> | null = null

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
  }
}

// Refs to all <img> elements for memory management
const imgRefs = ref<(HTMLImageElement | null)[]>([])

// IntersectionObserver for current-page tracking
let observer: IntersectionObserver | null = null
let scrollRafId = 0
let lastReconciledCenter = -1
let programmaticScrollTarget: number | null = null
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
        img.removeAttribute('src')
      }
    }
  }
}

// Flag to distinguish scroll-initiated page changes from external (keyboard, programmatic)
let fromScroll = false
let lastScrollTop = 0
let fromScrollTimer: ReturnType<typeof setTimeout> | null = null
let keyboardActive = false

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
      // Reached target (or no target found) — clear target
      programmaticScrollTarget = null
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
    if (fromScrollTimer) clearTimeout(fromScrollTimer)
    fromScrollTimer = setTimeout(() => { fromScroll = false }, 200)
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

function handleWheel(e: WheelEvent) {
  if (e.shiftKey) {
    // mahIndex-style: Shift+wheel = CSS scale zoom
    e.preventDefault()

    // 记录缩放前的当前页（Bug 1）
    const beforeZoomIdx = (() => {
      if (!scrollContainer.value) return -1
      const scrollCenter = scrollContainer.value.scrollTop + scrollContainer.value.clientHeight / 2
      let closest = 0, minDist = Infinity
      for (const p of pagePositions) {
        const d = Math.abs((p.top + p.height / 2) - scrollCenter)
        if (d < minDist) { minDist = d; closest = p.index }
      }
      return closest
    })()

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
      } else if (props.scrollDisplayMode !== 'single' && i < props.totalPages - 1) {
        // Bug 3: restore scrollGap when zoom returns to 1x
        card.style.marginBottom = props.scrollGap + 'px'
      } else {
        card.style.marginBottom = ''
      }
    })

    updatePagePositions()
    isZoomed.value = zoomLevel !== 1

    // Bug 1: zoom 后重新定位到缩放前的那一页
    if (beforeZoomIdx >= 0) scrollToPage(beforeZoomIdx)
    return
  }

  if (e.ctrlKey) {
    isZoomed.value = true
    if (zoomTimer) clearTimeout(zoomTimer)
    zoomTimer = setTimeout(() => { isZoomed.value = false }, 500)
  }

  onScrollThrottled()
}

function scrollToPage(index: number) {
  if (!scrollContainer.value) return
  if (positionsDirty) updatePagePositions()
  const safeIndex = Math.max(0, Math.min(index, props.totalPages - 1)) // Bug 9
  const pos = pagePositions.find(p => p.index === safeIndex)
  if (pos) {
    // Bug 15: set programmatic target to prevent scroll-feedback loop
    programmaticScrollTarget = safeIndex
    scrollContainer.value.scrollTo({ top: pos.top, behavior: 'smooth' })
  }
}

watch(() => props.scrollDisplayMode, () => {
  zoomLevel = 1
  isZoomed.value = false
  positionsDirty = true
  nextTick(() => {
    updatePagePositions()
    updateSnapBehavior()
    scrollToPage(props.currentPage)
  })
})

// External page changes (keyboard, programmatic) → scroll to page
watch(() => props.currentPage, (newPage) => {
  if (keyboardActive) {
    keyboardActive = false
    return
  }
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

// mahIndex-style touch handling
function onTouchStart(e: TouchEvent) {
  if (e.touches.length === 2) isZoomed.value = true
}
function onTouchEnd() {
  isZoomed.value = false
}

// ResizeObserver for snap behavior on window resize
let resizeObserver: ResizeObserver | null = null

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
  if (scrollContainer.value) {
    resizeObserver = new ResizeObserver(() => updateSnapBehavior())
    resizeObserver.observe(scrollContainer.value)
  }

  // Capture-phase keyboard listener: intercept arrow keys when zoomed in
  document.addEventListener('keydown', onInternalKeyDown, { capture: true })
})

onUnmounted(() => {
  observer?.disconnect()
  mutationObserver?.disconnect()
  resizeObserver?.disconnect()
  cancelAnimationFrame(scrollRafId)
  if (scrollEndTimer) clearTimeout(scrollEndTimer)
  if (zoomTimer) clearTimeout(zoomTimer)
  if (fromScrollTimer) clearTimeout(fromScrollTimer)
  document.removeEventListener('keydown', onInternalKeyDown, { capture: true })
})

function onInternalKeyDown(e: KeyboardEvent) {
  const key = e.key
  const isArrow = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
  if (!isArrow) return
  if (key === 'Escape') return

  e.preventDefault()
  e.stopImmediatePropagation()

  if (zoomLevel > 1.5 && scrollContainer.value) {
    isZoomed.value = true
    const step = scrollContainer.value.clientHeight * 0.3
    const delta = (key === 'ArrowDown' || key === 'ArrowRight') ? step : -step
    scrollContainer.value.scrollBy({ top: delta, behavior: 'smooth' })
    return
  }

  keyboardActive = true
  const forward = key === 'ArrowDown' || key === 'ArrowRight'
  const target = Math.max(0, Math.min(props.currentPage + (forward ? 1 : -1), props.totalPages - 1))
  scrollToPage(target)
  emit('update:currentPage', target)
  reconcileImages(target)
}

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
      el.addEventListener('error', () => {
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
    :style="{ scrollSnapType: isZoomed ? 'none' : '' }"
    @wheel="handleWheel"
    @touchstart="onTouchStart"
    @touchend="onTouchEnd"
  >
    <div
      v-for="i in totalPages"
      :key="i"
      :data-page-index="i - 1"
      class="scroll-page"
      :class="{ 'scroll-page--single': scrollDisplayMode === 'single' }"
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
  display: block;
  user-select: none;
  -webkit-user-drag: none;
}
</style>
