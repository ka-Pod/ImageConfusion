import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest'
import { type VueWrapper, mount } from '@vue/test-utils'
import ScrollLayout from './ScrollLayout.vue'

// Shared wrapper for test isolation — each test's wrapper is unmounted in afterEach
let sharedWrapper: VueWrapper | null = null

afterEach(() => {
  sharedWrapper?.unmount()
  sharedWrapper = null
})

// IntersectionObserver is not available in happy-dom.
// Use a plain class (not vi.fn()) so `new IntersectionObserver(...)` works.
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

function createWrapper(props = {}) {
  sharedWrapper = mount(ScrollLayout, {
    props: {
      pageUrl: (i: number) => `/page/${i}`,
      totalPages: 10,
      currentPage: 0,
      scrollGap: 16,
      scrollDisplayMode: 'multi',
      ...props,
    },
  })
  return sharedWrapper
}

describe('ScrollLayout', () => {
  it('renders 10 pages', () => {
    const wrapper = createWrapper()
    const pages = wrapper.findAll('[data-page-index]')
    expect(pages.length).toBe(10)
  })

  it('adds single-page class in single mode', () => {
    const wrapper = createWrapper({ scrollDisplayMode: 'single' })
    expect(wrapper.find('.scroll-container--single').exists()).toBe(true)
  })

  it('sets data-page-index sequentially', () => {
    const wrapper = createWrapper()
    wrapper.findAll('[data-page-index]').forEach((p, i) => {
      expect(p.attributes('data-page-index')).toBe(String(i))
    })
  })

  it('renders img elements inside each page', () => {
    const wrapper = createWrapper()
    const imgs = wrapper.findAll('img')
    expect(imgs.length).toBe(10)
  })

  it('watch on currentPage does not throw', async () => {
    const wrapper = createWrapper()
    await wrapper.setProps({ currentPage: 5 })
    expect(true).toBe(true)
  })
})

describe('ScrollLayout keyboard navigation', () => {
  it('arrow down emits update:currentPage and scrolls', async () => {
    sharedWrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 5, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    await sharedWrapper.vm.$nextTick()
    await sharedWrapper.vm.$nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(sharedWrapper.emitted('update:currentPage')).toBeTruthy()
    expect(sharedWrapper.emitted('update:currentPage')![0][0]).toBe(6)
  })

  it('arrow up emits update:currentPage with prev page', async () => {
    sharedWrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 5, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    await sharedWrapper.vm.$nextTick()
    await sharedWrapper.vm.$nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(sharedWrapper.emitted('update:currentPage')![0][0]).toBe(4)
  })

  it('does not go below page 0', async () => {
    sharedWrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 0, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    await sharedWrapper.vm.$nextTick()
    await sharedWrapper.vm.$nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(sharedWrapper.emitted('update:currentPage')![0][0]).toBe(0)
  })

  it('does not go above last page', async () => {
    sharedWrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 9, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    await sharedWrapper.vm.$nextTick()
    await sharedWrapper.vm.$nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(sharedWrapper.emitted('update:currentPage')![0][0]).toBe(9)
  })
})

describe('ScrollLayout zoom behavior', () => {
  it('apply scale transform on Shift+wheel', async () => {
    sharedWrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 3, currentPage: 0, scrollGap: 16, scrollDisplayMode: 'single' },
    })
    const container = sharedWrapper.find('.scroll-container')
    container.trigger('wheel', { deltaY: -120, shiftKey: true })
    const imgs = sharedWrapper.findAll('img')
    imgs.forEach(img => {
      expect(img.attributes('style')).toContain('scale(1.1)')
    })
  })

  it('disable snap when isZoomed is true', async () => {
    sharedWrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 3, currentPage: 0, scrollGap: 16, scrollDisplayMode: 'single' },
    })
    const container = sharedWrapper.find('.scroll-container')
    container.trigger('wheel', { deltaY: -120, shiftKey: true })
    await sharedWrapper.vm.$nextTick()
    const style = container.attributes('style') || ''
    expect(style).toContain('none')
  })
})
