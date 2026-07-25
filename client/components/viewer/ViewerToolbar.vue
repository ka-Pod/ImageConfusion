<script setup lang="ts">
defineProps<{
  currentPage: number
  totalPages: number
  mode: 'single' | 'scroll' | 'double'
  zoomMode: boolean
}>()

const emit = defineEmits<{
  close: []
  toggleZoomMode: []
}>()
</script>

<template>
  <div class="viewer-toolbar">
    <button class="toolbar-btn toolbar-btn-close" @click="emit('close')">
      ✕
    </button>
    <span class="toolbar-page-indicator">
      {{ currentPage + 1 }} / {{ totalPages }}
    </span>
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
  height: 52px;
  z-index: 9999;
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
  background: #000;
  color: #fff;
  border-bottom: 2px solid #333;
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
