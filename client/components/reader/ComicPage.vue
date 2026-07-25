<script setup lang="ts">
const props = defineProps<{
  src: string
  index: number
  total: number
}>()

const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <div class="reader-item" @click="emit('click')">
    <img
      :src="src"
      :alt="`第 ${index + 1} 页`"
    />
    <div class="page-counter">{{ index + 1 }} / {{ total }}</div>
  </div>
</template>

<style scoped>
.reader-item {
  flex: 0 0 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  width: 100%;
  height: 100%;
}

.reader-item img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.page-counter {
  position: absolute;
  bottom: 12px;
  right: 12px;
  z-index: 1;
  background: rgba(74, 111, 165, 0.9);
  color: #fff;
  padding: 4px 12px;
  font-size: 0.9rem;
  font-weight: 700;
}
</style>
