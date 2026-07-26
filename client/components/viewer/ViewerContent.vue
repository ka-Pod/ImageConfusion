<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import type { ViewerMode } from '../../composables/useSettings'
import ViewerToolbar from './ViewerToolbar.vue'
import SingleLayout from './layouts/SingleLayout.vue'
import ScrollLayout from './layouts/ScrollLayout.vue'
import DoubleLayout from './layouts/DoubleLayout.vue'
import { useSettings } from '../../composables/useSettings'

const props = defineProps<{
  comicId: string
  startPage: number
  totalPages: number
  mode: ViewerMode
}>()

const emit = defineEmits<{ close: [] }>()

const { settings, updateSetting } = useSettings()
const currentPage = ref(props.startPage)
const internalTotal = computed(() => props.totalPages)
const toolbarHidden = ref(false)

function onToolbarVisible(v: boolean) {
  if (props.mode === 'scroll') toolbarHidden.value = v
}

function pageUrl(index: number): string {
  return `/api/gallery/${props.comicId}/page/${index}`
}

function currentSrc(): string {
  return pageUrl(currentPage.value)
}

function closeViewer() {
  emit('close')
}

function prevPage() {
  if (currentPage.value > 0) currentPage.value--
}

function nextPage() {
  if (currentPage.value < internalTotal.value - 1) currentPage.value++
}

function toggleZoomMode() {
  zoomMode.value = !zoomMode.value
}

function toggleScrollDisplayMode() {
  updateSetting(
    'scrollDisplayMode',
    settings.scrollDisplayMode === 'single' ? 'multi' : 'single'
  )
}

// ── Prevent body scrollbar when viewer is open ──
onMounted(() => {
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown', onKeyDown)
})
onUnmounted(() => {
  document.body.style.overflow = ''
  document.removeEventListener('keydown', onKeyDown)
})

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault()
    prevPage()
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault()
    nextPage()
  } else if (e.key === 'Escape') {
    closeViewer()
  }
}


</script>

<template>
  <div class="viewer-content">
    <ViewerToolbar
      :current-page="currentPage"
      :total-pages="internalTotal"
      :mode="mode"
      :scroll-display-mode="settings.scrollDisplayMode"
      :hidden="toolbarHidden"
      @close="closeViewer"
      @toggle-scroll-display-mode="toggleScrollDisplayMode"
    />

    <SingleLayout
      v-if="mode === 'single'"
      :src="currentSrc()"
      :total-pages="internalTotal"
      :current-page="currentPage"
      @prev-page="prevPage"
      @next-page="nextPage"
    />

    <ScrollLayout
      v-else-if="mode === 'scroll'"
      :page-url="pageUrl"
      :total-pages="internalTotal"
      :current-page="currentPage"
      :scroll-gap="settings.scrollGap"
      :scroll-display-mode="settings.scrollDisplayMode"
      @update:current-page="currentPage = $event"
      @toolbar-visible="onToolbarVisible"
    />

    <DoubleLayout
      v-else-if="mode === 'double'"
      :page-url="pageUrl"
      :total-pages="internalTotal"
      :current-page="currentPage"
      @prev-page="prevPage"
      @next-page="nextPage"
    />
  </div>
</template>

<style scoped>
.viewer-content {
  position: fixed;
  inset: 0;
  background: #000;
  z-index: 1;
  overflow: hidden;
}
</style>
