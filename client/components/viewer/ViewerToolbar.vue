<script setup lang="ts">
defineProps<{
  currentPage: number
  totalPages: number
  mode: 'single' | 'scroll' | 'double'
  zoomMode: boolean
  scrollDisplayMode: 'single' | 'multi'
  hidden: boolean
}>()

const emit = defineEmits<{
  close: []
  toggleZoomMode: []
  toggleScrollDisplayMode: []
}>()
</script>

<template>
  <div class="viewer-toolbar" :class="{ hidden }">
    <button class="toolbar-btn toolbar-btn-close" @click="emit('close')">
      ✕
    </button>
    <span class="toolbar-page-indicator">
      {{ currentPage + 1 }} / {{ totalPages }}
    </span>
    <button
      v-if="mode === 'scroll'"
      class="toolbar-btn"
      @click="emit('toggleScrollDisplayMode')"
    >
      {{ scrollDisplayMode === 'single' ? '多页' : '单页' }}
    </button>
    <button
      v-if="mode === 'scroll'"
      class="toolbar-btn toolbar-btn-toggle"
      @click="emit('toggleZoomMode')"
    >
      {{ zoomMode ? '缩放中' : '滚动中' }}
    </button>
  </div>
</template>

<style scoped>
.viewer-toolbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 48px;
  z-index: 9999;
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  transition: transform 0.25s ease;
}

.viewer-toolbar.hidden {
  transform: translateY(-100%);
}

.toolbar-btn {
  background: transparent;
  border: 2px solid #555;
  color: #fff;
  font-size: 1rem;
  padding: 6px 14px;
  cursor: pointer;
  font-weight: 700;
  line-height: 1;
  transition: background 0.1s, color 0.1s;
}
.toolbar-btn:hover {
  background: #fff;
  color: #000;
}

.toolbar-btn-close {
  font-size: 1.1rem;
  padding: 6px 12px;
}

.toolbar-page-indicator {
  flex: 1;
  text-align: center;
  font-size: 1rem;
  font-weight: 700;
}
</style>
