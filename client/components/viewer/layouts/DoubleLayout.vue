<script setup lang="ts">
import { computed, ref } from 'vue'
import { useZoomPan } from '../composables/useZoomPan'

const props = defineProps<{
  pageUrl: (index: number) => string
  totalPages: number
  currentPage: number
}>()

const emit = defineEmits<{
  prevPage: []
  nextPage: []
}>()

const spreadRef = ref<HTMLElement | null>(null)
let clickStartX = 0
let clickStartY = 0

const { zoomStyle, handleWheel, handleDblClick, handleMouseDown, handleMouseMove, handleMouseUp } =
  useZoomPan({ zoomTarget: spreadRef, zoomMode: 'transform' })

const spreads = computed(() => {
  const result: number[][] = []
  for (let i = 0; i < props.totalPages; i += 2) {
    const pair = [i]
    if (i + 1 < props.totalPages) pair.push(i + 1)
    result.push(pair)
  }
  return result
})

const currentSpreadIndex = computed(() => Math.floor(props.currentPage / 2))
const currentSpread = computed(() => spreads.value[currentSpreadIndex.value] ?? [])

const isFirstPage = computed(() => props.currentPage <= 0)
const isLastPage = computed(() => props.currentPage >= props.totalPages - 1)

function recordClickStart(e: MouseEvent) {
  clickStartX = e.clientX
  clickStartY = e.clientY
}

function handleMouseDownCombined(e: MouseEvent) {
  recordClickStart(e)
  handleMouseDown(e)
}

function onSpreadClick(e: MouseEvent) {
  const dx = Math.abs(e.clientX - clickStartX)
  const dy = Math.abs(e.clientY - clickStartY)
  if (dx > 5 || dy > 5) return  // was a drag, not a click

  if (!spreadRef.value) return
  const rect = spreadRef.value.getBoundingClientRect()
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
    ref="spreadRef"
    class="double-wrapper"
    :style="{ paddingTop: '52px', boxSizing: 'border-box' }"
    @wheel="handleWheel"
    @dblclick="handleDblClick"
    @mousedown="handleMouseDownCombined"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
    @click="onSpreadClick"
  >
    <div class="double-zoom-layer" :style="zoomStyle">
      <div
        v-for="pageIdx in currentSpread"
        :key="pageIdx"
        class="double-page"
      >
        <img
          :src="pageUrl(pageIdx)"
          class="double-image"
          alt=""
          draggable="false"
        />
      </div>
    </div>

    <button
      v-if="!isFirstPage"
      class="nav-arrow nav-arrow--prev"
      @click.stop="emit('prevPage')"
    >◀</button>
    <button
      v-if="!isLastPage"
      class="nav-arrow nav-arrow--next"
      @click.stop="emit('nextPage')"
    >▶</button>
  </div>
</template>

<style scoped>
.double-wrapper {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
  overflow: hidden;
  cursor: default;
}

.double-zoom-layer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
  width: 100%;
  height: 100%;
}

.double-page {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  max-height: calc(100vh - 52px);
}

.double-image {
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
