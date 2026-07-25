<script setup lang="ts">
import { useRoute } from 'vue-router'
import ViewerContent from '../components/viewer/ViewerContent.vue'
import type { ViewerMode } from '../composables/useSettings'

const route = useRoute()
const comicId = route.params.comicId as string
const startPage = parseInt((route.query.page as string) || '0', 10)
const totalPages = parseInt((route.query.total as string) || '1', 10)
const modeParam = route.query.mode as string
const mode: ViewerMode = (['single', 'scroll', 'double'] as ViewerMode[]).includes(modeParam as ViewerMode)
  ? (modeParam as ViewerMode)
  : 'single'
</script>

<template>
  <ViewerContent
    :comic-id="comicId"
    :start-page="startPage"
    :total-pages="totalPages"
    :mode="mode"
    @close="window.close()"
  />
</template>
