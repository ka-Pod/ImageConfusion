<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import PhotoSwipe from 'photoswipe'
import 'photoswipe/dist/photoswipe.css'
const route = useRoute()
const comicId = route.params.comicId as string
const currentIndex = ref(parseInt((route.query.page as string) || '0', 10))
const totalPages = ref(parseInt((route.query.total as string) || '1', 10))

const items = computed(() =>
  Array.from({ length: totalPages.value }, (_, i) => ({
    src: `/api/gallery/${comicId}/page/${i}`,
    w: 0,
    h: 0,
  }))
)

let pswp: PhotoSwipe | null = null
let intentionalClose = false

async function loadImageDimensions() {
  const promises = items.value.map(item =>
    new Promise<void>((resolve) => {
      const img = new Image()
      img.onload = () => { item.w = img.naturalWidth; item.h = img.naturalHeight; resolve() }
      img.onerror = () => { item.w = 1; item.h = 1; resolve() }
      img.src = item.src
    })
  )
  await Promise.all(promises)
}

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
    wheelToZoom: true,
    pinchToClose: false,
    closeOnVerticalDrag: false,
    clickToCloseNonZoomable: false,
    preload: [2, 2],
  })

  pswp.on('change', () => {
    currentIndex.value = pswp!.currIndex
  })

  pswp.on('close', () => {
    window.close()
  })

  pswp.init()

  const origClose = pswp.close.bind(pswp)
  pswp.close = () => {
    if (intentionalClose) {
      origClose()
    }
  }
}

function navigateTo(index: number) {
  if (pswp && index >= 0 && index < totalPages.value) {
    pswp.goTo(index)
  }
}

function closePopup() {
  intentionalClose = true
  if (pswp) pswp.close()
  else window.close()
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    intentionalClose = true
    if (pswp) pswp.close()
    else window.close()
  }
}

onMounted(async () => {
  document.addEventListener('keydown', onKeyDown, true)
  await loadImageDimensions()
  initPhotoSwipe()
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeyDown, true)
  if (pswp) {
    pswp.destroy()
    pswp = null
  }
})
</script>

<template>
  <div class="viewer-root">
    <div class="viewer-toolbar">
      <button class="toolbar-btn close-btn" @click="closePopup">&#10005;</button>
      <span class="page-indicator">{{ currentIndex + 1 }} / {{ totalPages }}</span>
      <div class="nav-buttons">
        <button
          class="toolbar-btn"
          :disabled="currentIndex <= 0"
          @click="navigateTo(currentIndex - 1)"
        >&#9664;</button>
        <button
          class="toolbar-btn"
          :disabled="currentIndex >= totalPages - 1"
          @click="navigateTo(currentIndex + 1)"
        >&#9654;</button>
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
