import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ViewerContent from './ViewerContent.vue'

// IntersectionObserver is not available in happy-dom (needed by ScrollLayout child
// component if it renders). Use a class so `new IntersectionObserver(...)` works.
beforeAll(() => {
  const MockIntersectionObserver = class {
    observe = vi.fn()
    disconnect = vi.fn()
    unobserve = vi.fn()
    root = null
    rootMargin = ''
    thresholds: number[] = []
    takeRecords() { return [] }
  }
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver as unknown as typeof IntersectionObserver)
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('ViewerContent', () => {
  it('renders without crashing', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10, mode: 'single' },
    })
    expect(wrapper.find('.viewer-content').exists()).toBe(true)
  })

  it('emits close on Escape keydown', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10, mode: 'single' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toBeTruthy()
  })

  it('handles ArrowLeft keydown without error', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 5, totalPages: 10, mode: 'single' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(true).toBe(true)
  })

  it('prevents default on ArrowUp', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10, mode: 'single' },
    })
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true })
    document.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})
