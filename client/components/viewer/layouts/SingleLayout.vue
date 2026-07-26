<script setup lang="ts">
import { computed, ref } from 'vue'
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

let clickStartX = 0
let clickStartY = 0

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

function recordClickStart(e: MouseEvent) {
  clickStartX = e.clientX
  clickStartY = e.clientY
}

function handleMouseDownCombined(e: MouseEvent) {
  recordClickStart(e)
  handleMouseDown(e)
}

function handleClick(e: MouseEvent) {
  const dx = Math.abs(e.clientX - clickStartX)
  const dy = Math.abs(e.clientY - clickStartY)
  if (dx > 5 || dy > 5) return  // was a drag, not a click

  if (!wrapperRef.value) return
  const rect = wrapperRef.value.getBoundingClientRect()
  const x = e.clientX - rect.left
  if (x < rect.width / 2) {
    emit('prevPage')
  } else {
    emit('nextPage')
  }
}

const isFirstPage = computed(() => props.currentPage <= 0)
const isLastPage = computed(() => props.currentPage >= props.totalPages - 1)
</script>

<template>
  <div
    ref="wrapperRef"
    class="single-wrapper"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
    @mousedown="handleMouseDownCombined"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
    @touchstart.passive="handleTouchStart"
    @touchmove.passive="handleTouchMove"
    @touchend="handleTouchEnd"
    @click="handleClick"
  >
    <button
      v-if="!isFirstPage"
      class="nav-arrow nav-arrow--prev"
      @click.stop="emit('prevPage')"
    >◀</button>
    <img
      v-if="src"
      :src="src"
      class="single-image"
      :style="zoomStyle"
      alt=""
      draggable="false"
    />
    <button
      v-if="!isLastPage"
      class="nav-arrow nav-arrow--next"
      @click.stop="emit('nextPage')"
    >▶</button>
  </div>
</template>

<style scoped>
.single-wrapper {
  position: relative;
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

.nav-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 48px;
  height: 48px;
  background: rgba(0,0,0,0.15);
  border: none;
  color: rgba(255,255,255,0.6);
  font-size: 1.5rem;
  cursor: pointer;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s, color 0.15s;
  line-height: 1;
}
.nav-arrow:hover {
  background: rgba(0,0,0,0.4);
  color: #fff;
}
.nav-arrow--prev { left: 8px; }
.nav-arrow--next { right: 8px; }
</style>
