import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ScrollLayout from './ScrollLayout.vue'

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
  return mount(ScrollLayout, {
    props: {
      pageUrl: (i: number) => `/page/${i}`,
      totalPages: 10,
      currentPage: 0,
      scrollGap: 16,
      scrollDisplayMode: 'multi',
      ...props,
    },
  })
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
