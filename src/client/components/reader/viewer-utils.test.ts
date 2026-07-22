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
function makeMockPswp() {
  return {
    currSlide: { currZoomLevel: 1 },
    zoomTo: () => {},
    prev: () => {},
    next: () => {},
  } as any
}

  test('ctrl+wheel up zooms in', () => {
    let zoomLevel = 0
    const mockPswp = makeMockPswp()
    mockPswp.zoomTo = (level: number, _opts: any) => { zoomLevel = level }
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(zoomLevel).toBe(1.1)
  })

  test('ctrl+wheel down zooms out', () => {
    let zoomLevel = 0
    const mockPswp = makeMockPswp()
    mockPswp.zoomTo = (level: number, _opts: any) => { zoomLevel = level }
    const e = new WheelEvent('wheel', { deltaY: 100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(zoomLevel).toBe(0.9)
  })

  test('wheel down calls next', () => {
    let called = ''
    const mockPswp = makeMockPswp()
    mockPswp.prev = () => { called = 'prev' }
    mockPswp.next = () => { called = 'next' }
    const e = new WheelEvent('wheel', { deltaY: 100 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(called).toBe('next')
  })

  test('wheel up calls prev', () => {
    let called = ''
    const mockPswp = makeMockPswp()
    mockPswp.prev = () => { called = 'prev' }
    mockPswp.next = () => { called = 'next' }
    const e = new WheelEvent('wheel', { deltaY: -100 })
    e.preventDefault = () => {}
    handleWheel(e, mockPswp)
    expect(called).toBe('prev')
  })
})
