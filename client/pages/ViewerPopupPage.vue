<script setup lang="ts">
import { useRoute } from 'vue-router'
import ViewerContent from '../components/viewer/ViewerContent.vue'

const route = useRoute()
const comicId = route.params.comicId as string
const startPage = parseInt((route.query.page as string) || '0', 10)
const totalPages = parseInt((route.query.total as string) || '1', 10)
const modeParam = route.query.mode as string
const mode = ['single', 'scroll', 'double'].includes(modeParam) ? modeParam : 'single'
</script>

<template>
  <ViewerContent
    :comic-id="comicId"
    :start-page="startPage"
    :total-pages="totalPages"
    :mode="mode as 'single' | 'scroll' | 'double'"
    @close="window.close()"
  />
</template>
