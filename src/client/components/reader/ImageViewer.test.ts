import { expect, test, describe } from 'bun:test'
import './happy-dom-setup'
import { preloadAdjacent, handleWheel } from './image-viewer-utils'

describe('preloadAdjacent', () => {
  test('creates preload links for ±2 pages in range', () => {
    const urls = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg', 'f.jpg']
    const result = preloadAdjacent(3, urls)
    expect(result).toHaveLength(5)
    // index 3 → preload indices 1,2,3,4,5
    expect(result[0].href).toContain('b.jpg')
    expect(result[2].href).toContain('d.jpg')
    expect(result[4].href).toContain('f.jpg')
    result.forEach(link => link.remove())
  })

  test('clamps to bounds (first page)', () => {
    const urls = ['a.jpg', 'b.jpg', 'c.jpg']
    const result = preloadAdjacent(0, urls)
    expect(result).toHaveLength(3)
    expect(result[0].href).toContain('a.jpg')
    expect(result[2].href).toContain('c.jpg')
    result.forEach(link => link.remove())
  })

  test('clamps to bounds (last page)', () => {
    const urls = ['a.jpg', 'b.jpg', 'c.jpg']
    const result = preloadAdjacent(2, urls)
    expect(result).toHaveLength(3)
    expect(result[0].href).toContain('a.jpg')
    expect(result[2].href).toContain('c.jpg')
    result.forEach(link => link.remove())
  })

  test('clears previous links before creating new ones', () => {
    const urls1 = ['a.jpg', 'b.jpg', 'c.jpg']
    const urls2 = ['x.jpg', 'y.jpg', 'z.jpg']
    const result1 = preloadAdjacent(0, urls1)
    const result2 = preloadAdjacent(0, urls2)
    // result1 links should be removed from head
    result1.forEach(link => {
      expect(link.parentNode).toBeNull()
    })
    expect(result2).toHaveLength(3)
    expect(result2[0].href).toContain('x.jpg')
    result2.forEach(link => link.remove())
  })
})

describe('handleWheel', () => {
  test('ctrl+wheel calls viewer.zoom', () => {
    let zoomRatio = 0
    const mockViewer = { zoom: (r: number) => { zoomRatio = r }, prev: () => {}, next: () => {} }
    const e = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true })
    e.preventDefault = () => {}
    handleWheel(e, mockViewer as unknown as import('viewerjs').default, {} as HTMLElement)
    expect(zoomRatio).toBe(0.1)
  })

  test('wheel down calls viewer.next', () => {
    let called = ''
    const mockViewer = { zoom: () => {}, prev: () => { called = 'prev' }, next: () => { called = 'next' } }
    const e = new WheelEvent('wheel', { deltaY: 100 })
    e.preventDefault = () => {}
    handleWheel(e, mockViewer as unknown as import('viewerjs').default, {} as HTMLElement)
    expect(called).toBe('next')
  })

  test('wheel up calls viewer.prev', () => {
    let called = ''
    const mockViewer = { zoom: () => {}, prev: () => { called = 'prev' }, next: () => { called = 'next' } }
    const e = new WheelEvent('wheel', { deltaY: -100 })
    e.preventDefault = () => {}
    handleWheel(e, mockViewer as unknown as import('viewerjs').default, {} as HTMLElement)
    expect(called).toBe('prev')
  })
})
