// client/components/viewer/composables/useZoomPan.test.ts
import { describe, it, expect } from 'bun:test'
import { useZoomPan } from './useZoomPan'

// Pure function tests — composable internal logic extracted as helpers
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function calcZoomLevel(current: number, delta: number): number {
  const step = delta < 0 ? 0.1 : -0.1
  return clamp(current + step, 0.5, 5)
}

function calcTransformOrigin(
  cursorX: number, cursorY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  return {
    x: ((cursorX - rect.left) / rect.width) * 100,
    y: ((cursorY - rect.top) / rect.height) * 100,
  }
}

function clampPan(
  offsetX: number, offsetY: number,
  imageWidth: number, imageHeight: number,
  zoom: number, viewportWidth: number, viewportHeight: number
): { x: number; y: number } {
  const maxX = Math.max(0, (imageWidth * zoom - viewportWidth) / 2)
  const maxY = Math.max(0, (imageHeight * zoom - viewportHeight) / 2)
  return { x: clamp(offsetX, -maxX, maxX) || 0, y: clamp(offsetY, -maxY, maxY) || 0 }
}

describe('useZoomPan helpers', () => {
  describe('calcZoomLevel', () => {
    it('increments zoom on negative delta (scroll up)', () => {
      expect(calcZoomLevel(1, -100)).toBe(1.1)
    })
    it('decrements zoom on positive delta (scroll down)', () => {
      expect(calcZoomLevel(1, 100)).toBe(0.9)
    })
    it('clamps to minimum 0.5', () => {
      expect(calcZoomLevel(0.5, 100)).toBe(0.5)
    })
    it('clamps to maximum 5', () => {
      expect(calcZoomLevel(5, -100)).toBe(5)
    })
  })

  describe('calcTransformOrigin', () => {
    const rect = { left: 100, top: 200, width: 800, height: 600 }
    it('returns percentage for cursor at center', () => {
      const result = calcTransformOrigin(500, 500, rect)
      expect(result.x).toBeCloseTo(50, 0)
      expect(result.y).toBeCloseTo(50, 0)
    })
    it('returns percentage for cursor at top-left', () => {
      const result = calcTransformOrigin(100, 200, rect)
      expect(result.x).toBe(0)
      expect(result.y).toBe(0)
    })
  })

  describe('clampPan', () => {
    it('allows no pan when zoom = 1', () => {
      const result = clampPan(100, -50, 800, 600, 1, 800, 600)
      expect(result.x).toBe(0)
      expect(result.y).toBe(0)
    })
    it('clamps pan within bounds at zoom = 2', () => {
      // imageWidth*2 - viewport = 800, maxPanX = 400 each direction
      const result = clampPan(500, 0, 800, 600, 2, 800, 600)
      expect(result.x).toBe(400)
    })
    it('allows valid pan offset', () => {
      const result = clampPan(100, 50, 800, 600, 2, 800, 600)
      expect(result.x).toBe(100)
      expect(result.y).toBe(50)
    })
  })
})

describe('useZoomPan zoomStyle', () => {
  it('includes translate in zoomStyle transform when panOffset changes', () => {
    const { zoomStyle, panOffset, zoomLevel } = useZoomPan()
    zoomLevel.value = 2
    panOffset.value = { x: 100, y: 50 }
    const style = zoomStyle.value
    // transform should include both scale and translate
    expect(style.transform).toContain('scale(2)')
    expect(style.transform).toContain('translate(100px, 50px)')
  })

  it('resets translate when zoom resets', () => {
    const { zoomStyle, panOffset, zoomLevel, resetZoom } = useZoomPan()
    zoomLevel.value = 2
    panOffset.value = { x: 100, y: 50 }
    resetZoom()
    const style = zoomStyle.value
    expect(style.transform).toContain('scale(1)')
    expect(style.transform).toContain('translate(0px, 0px)')
  })
})
