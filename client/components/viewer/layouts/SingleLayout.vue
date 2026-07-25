<script setup lang="ts">
import { ref } from 'vue'
import { useZoomPan } from '../composables/useZoomPan'

const props = defineProps<{
  src: string
  totalPages: number
  currentPage: number
}>()

const emit = defineEmits<{
  prevPage: []
  nextPage: []
}>()

const wrapperRef = ref<HTMLElement | null>(null)

const {
  zoomStyle,
  handleWheel,
  handleDblClick,
  handleMouseDown,
  handleMouseMove,
  handleMouseUp,
  handleTouchStart,
  handleTouchMove,
  handleTouchEnd,
} = useZoomPan({ zoomTarget: wrapperRef, zoomMode: 'transform' })

function handleClick(e: MouseEvent) {
  if (!wrapperRef.value) return
  const rect = wrapperRef.value.getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    emit('prevPage')
  } else {
    emit('nextPage')
  }
}
</script>

<template>
  <div
    ref="wrapperRef"
    class="single-wrapper"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
    @mousedown="handleMouseDown"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
    @touchstart.passive="handleTouchStart"
    @touchmove.passive="handleTouchMove"
    @touchend="handleTouchEnd"
    @click="handleClick"
  >
    <img
      v-if="src"
      :src="src"
      class="single-image"
      :style="zoomStyle"
      alt=""
      draggable="false"
    />
  </div>
</template>

<style scoped>
.single-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: default;
}

.single-image {
  max-width: 100%;
  max-height: calc(100vh - 52px);
  object-fit: contain;
  display: block;
  user-select: none;
  -webkit-user-drag: none;
  transition: transform 0.1s ease-out;
}
</style>
