import { expect, test, describe } from 'bun:test'
import './test-dom-setup'
import { handleWheel, buildViewerUrl } from './viewer-utils'

describe('buildViewerUrl', () => {
  test('generates correct URL with page and total', () => {
    const url = buildViewerUrl('comic-123', 3, 12)
    expect(url).toBe('/viewer/comic-123?page=3&total=12')
  })

  test('handles page 0', () => {
    const url = buildViewerUrl('test-id', 0, 1)
    expect(url).toBe('/viewer/test-id?page=0&total=1')
  })
})

describe('handleWheel', () => {
function makePswp(panY = 0) {
  return {
    currSlide: {
      currZoomLevel: 1,
      pan: { x: 0, y: panY },
      applyCurrentZoomPan: () => {},
    },
    zoomTo: (_level: number, _opts: any) => {},
  } as any
}

  test('ctrl+wheel up zooms in', () => {
    let zoomLevel = 0
    const mockPswp = makePswp()
    mockPswp.zoomTo = (level: number, _opts: any) => { zoomLevel = level }
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(zoomLevel).toBe(1.1)
  })

  test('ctrl+wheel down zooms out', () => {
    let zoomLevel = 0
    const mockPswp = makePswp()
    mockPswp.zoomTo = (level: number, _opts: any) => { zoomLevel = level }
    const e = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(zoomLevel).toBe(0.9)
  })

  test('wheel down pans image down', () => {
    const mockPswp = makePswp(0)
    const e = new WheelEvent('wheel', { deltaY: 100 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(mockPswp.currSlide.pan.y).toBe(-100)
  })

  test('wheel up pans image up', () => {
    const mockPswp = makePswp(0)
    const e = new WheelEvent('wheel', { deltaY: -100 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(mockPswp.currSlide.pan.y).toBe(100)
  })

  test('wheel pan accumulates', () => {
    const mockPswp = makePswp(50)
    const e = new WheelEvent('wheel', { deltaY: 30 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(mockPswp.currSlide.pan.y).toBe(20)
  })
})
