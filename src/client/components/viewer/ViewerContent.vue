<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import ViewerToolbar from './ViewerToolbar.vue'
import SingleLayout from './layouts/SingleLayout.vue'

const props = defineProps<{
  comicId: string
  startPage: number
  totalPages: number
}>()

const emit = defineEmits<{ close: [] }>()

const currentPage = ref(props.startPage)
const internalTotal = computed(() => props.totalPages)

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
      @close="closeViewer"
    />

    <SingleLayout
      :src="currentSrc()"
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