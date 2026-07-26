// client/components/viewer/composables/useZoomPan.ts
import { ref, computed, type Ref, type ComputedRef } from 'vue'

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function calcZoomLevel(current: number, deltaY: number): number {
  const step = deltaY < 0 ? 0.1 : -0.1
  return clamp(current + step, 0.5, 5)
}

export function calcTransformOrigin(
  cursorX: number, cursorY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  return {
    x: ((cursorX - rect.left) / rect.width) * 100,
    y: ((cursorY - rect.top) / rect.height) * 100,
  }
}

export function clampPan(
  offsetX: number, offsetY: number,
  imageWidth: number, imageHeight: number,
  zoom: number, viewportWidth: number, viewportHeight: number
): { x: number; y: number } {
  const maxX = Math.max(0, (imageWidth * zoom - viewportWidth) / 2)
  const maxY = Math.max(0, (imageHeight * zoom - viewportHeight) / 2)
  return { x: clamp(offsetX, -maxX, maxX) || 0, y: clamp(offsetY, -maxY, maxY) || 0 }
}

export type ZoomMode = 'transform' | 'width'

export function useZoomPan(opts?: {
  zoomTarget?: Ref<HTMLElement | null>
  zoomMode?: ZoomMode
}) {
  const zoomMode = opts?.zoomMode ?? 'transform'
  const zoomLevel = ref(1)
  const panOffset = ref({ x: 0, y: 0 })
  const lastTransformOrigin = ref({ x: 50, y: 50 })
  let isDragging = false
  let dragStart = { x: 0, y: 0 }
  let dragOffset = { x: 0, y: 0 }
  let imageWidth = 1
  let imageHeight = 1
  let viewportWidth = 0
  let viewportHeight = 0

  const zoomStyle: ComputedRef<Record<string, string>> = computed(() => {
    if (zoomMode === 'width') {
      return {
        width: `${100 * zoomLevel.value}%`,
        maxWidth: `${100 * zoomLevel.value}%`,
      }
    }
    return {
      transform: `scale(${zoomLevel.value}) translate(${panOffset.value.x}px, ${panOffset.value.y}px)`,
      transformOrigin: `${lastTransformOrigin.value.x}% ${lastTransformOrigin.value.y}%`,
    }
  })

  function updateViewportMetrics(target: HTMLElement) {
    const rect = target.getBoundingClientRect()
    viewportWidth = rect.width
    viewportHeight = rect.height
    const imgs = target.querySelectorAll('img')
    if (imgs.length > 0) {
      let totalWidth = 0
      let totalHeight = 0
      imgs.forEach(img => {
        const ir = img.getBoundingClientRect()
        totalWidth += ir.width
        totalHeight = Math.max(totalHeight, ir.height)
      })
      imageWidth = totalWidth / zoomLevel.value
      imageHeight = totalHeight / zoomLevel.value
    }
  }

  function handleWheel(e: WheelEvent) {
    if (!e.shiftKey) return
    e.preventDefault()
    if (zoomMode === 'transform') {
      if (!opts?.zoomTarget?.value) return
      const target = opts.zoomTarget.value
      const rect = target.getBoundingClientRect()
      const origin = calcTransformOrigin(e.clientX, e.clientY, rect)
      lastTransformOrigin.value = origin
    }
    zoomLevel.value = calcZoomLevel(zoomLevel.value, e.deltaY)
    if (opts?.zoomTarget?.value) {
      updateViewportMetrics(opts.zoomTarget.value)
      clampPanOffset()
    }
  }

  function handleDblClick() {
    resetZoom()
  }

  function handleMouseDown(e: MouseEvent) {
    if (zoomLevel.value <= 1) return
    if (!opts?.zoomTarget?.value) return
    isDragging = true
    dragStart = { x: e.clientX, y: e.clientY }
    dragOffset = { ...panOffset.value }
    updateViewportMetrics(opts.zoomTarget.value)

    // Set cursor style
    const target = opts.zoomTarget.value
    target.style.cursor = 'grabbing'
    e.preventDefault()
  }

  function handleMouseMove(e: MouseEvent) {
    if (!isDragging) return
    const dx = e.clientX - dragStart.x
    const dy = e.clientY - dragStart.y
    panOffset.value = { x: dragOffset.x + dx, y: dragOffset.y + dy }
    clampPanOffset()
  }

  function handleMouseUp() {
    if (!isDragging) return
    isDragging = false
    if (opts?.zoomTarget?.value) {
      opts.zoomTarget.value.style.cursor = zoomLevel.value > 1 ? 'grab' : 'default'
    }
  }

  function clampPanOffset() {
    panOffset.value = clampPan(
      panOffset.value.x, panOffset.value.y,
      imageWidth, imageHeight,
      zoomLevel.value, viewportWidth, viewportHeight
    )
  }

  function resetZoom() {
    zoomLevel.value = 1
    panOffset.value = { x: 0, y: 0 }
    lastTransformOrigin.value = { x: 50, y: 50 }
  }

  // Touch pinch support
  let lastTouchDist = 0

  function getTouchDist(touches: TouchList): number {
    const dx = touches[0].clientX - touches[1].clientX
    const dy = touches[0].clientY - touches[1].clientY
    return Math.sqrt(dx * dx + dy * dy)
  }

  function handleTouchStart(e: TouchEvent) {
    if (e.touches.length === 2) {
      lastTouchDist = getTouchDist(e.touches)
      e.preventDefault()
    }
  }

  function handleTouchMove(e: TouchEvent) {
    if (e.touches.length !== 2 || !lastTouchDist) return
    e.preventDefault()
    const dist = getTouchDist(e.touches)
    const delta = dist - lastTouchDist
    zoomLevel.value = calcZoomLevel(zoomLevel.value, -delta * 0.5)
    lastTouchDist = dist
  }

  function handleTouchEnd() {
    lastTouchDist = 0
  }

  return {
    zoomLevel,
    panOffset,
    lastTransformOrigin,
    zoomStyle,
    handleWheel,
    handleDblClick,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    resetZoom,
  }
}
