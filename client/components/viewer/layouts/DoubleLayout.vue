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

function onSpreadClick(e: MouseEvent) {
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
    @mousedown="handleMouseDown"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
    @click="onSpreadClick"
  >
    <div
      v-for="pageIdx in currentSpread"
      :key="pageIdx"
      class="double-page"
    >
      <img
        :src="pageUrl(pageIdx)"
        :style="zoomStyle"
        class="double-image"
        alt=""
        draggable="false"
      />
    </div>
  </div>
</template>

<style scoped>
.double-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  overflow: hidden;
  cursor: default;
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
</style>
