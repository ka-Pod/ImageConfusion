<script lang="ts">
export { preloadAdjacent, handleWheel } from './image-viewer-utils'
</script>

<script setup lang="ts">
import Viewer from 'viewerjs'
import 'viewerjs/dist/viewer.css'
import { ref, watch, onUnmounted, nextTick } from 'vue'
import { preloadAdjacent, handleWheel, clearPreloadLinks } from './image-viewer-utils'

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
let wheelHandler: ((e: WheelEvent) => void) | null = null
const wheelOptions: AddEventListenerOptions = { passive: false }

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
  wheelHandler = (e: WheelEvent) => handleWheel(e, viewer!, container)
  container.addEventListener('wheel', wheelHandler, wheelOptions)
  viewer.index = props.initialIndex
  viewer.show()
}

function destroyViewer() {
  if (wheelHandler && containerRef.value) {
    containerRef.value.removeEventListener('wheel', wheelHandler, wheelOptions)
    wheelHandler = null
  }
  if (viewer) {
    viewer.destroy()
    viewer = null
  }
  clearPreloadLinks()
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
