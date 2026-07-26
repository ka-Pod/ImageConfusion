import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import DoubleLayout from './DoubleLayout.vue'

function createWrapper(props = {}) {
  return mount(DoubleLayout, {
    props: {
      pageUrl: (i: number) => `/page/${i}`,
      totalPages: 10,
      currentPage: 0,
      ...props,
    },
  })
}

describe('DoubleLayout', () => {
  it('renders spread with 2 pages when currentPage is even and not last', () => {
    const wrapper = createWrapper({ currentPage: 2 })
    const imgs = wrapper.findAll('img')
    expect(imgs.length).toBe(2)
    expect(imgs[0].attributes('src')).toBe('/page/2')
    expect(imgs[1].attributes('src')).toBe('/page/3')
  })

  it('renders single page for incomplete last spread (odd totalPages)', () => {
    const wrapper = createWrapper({ currentPage: 10, totalPages: 11 })
    const imgs = wrapper.findAll('img')
    expect(imgs.length).toBe(1)
    expect(imgs[0].attributes('src')).toBe('/page/10')
  })

  it('shows prev arrow only when not first page', () => {
    const wrapper = createWrapper({ currentPage: 0 })
    expect(wrapper.find('.nav-arrow--prev').exists()).toBe(false)
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(true)

    const wrapper2 = createWrapper({ currentPage: 5 })
    expect(wrapper2.find('.nav-arrow--prev').exists()).toBe(true)
    expect(wrapper2.find('.nav-arrow--next').exists()).toBe(true)
  })

  it('hides next arrow on last page', () => {
    const wrapper = createWrapper({ currentPage: 9, totalPages: 10 })
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(false)
  })

  it('emits prevPage/nextPage on click halves', async () => {
    const wrapper = createWrapper({ currentPage: 5 })

    const el = wrapper.find('.double-wrapper').element as HTMLElement
    el.getBoundingClientRect = () => ({
      left: 0, top: 0, width: 800, height: 600,
      right: 800, bottom: 600, x: 0, y: 0,
    } as DOMRect)

    // Click left half — should emit prevPage
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 300 }))
    expect(wrapper.emitted('prevPage')).toBeTruthy()

    // Click right half — should emit nextPage
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 700, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 700, clientY: 300 }))
    expect(wrapper.emitted('nextPage')).toBeTruthy()
  })

  it('does not emit on drag (distance > 5px)', async () => {
    const wrapper = createWrapper({ currentPage: 5 })

    const el = wrapper.find('.double-wrapper').element as HTMLElement
    el.getBoundingClientRect = () => ({
      left: 0, top: 0, width: 800, height: 600,
      right: 800, bottom: 600, x: 0, y: 0,
    } as DOMRect)

    // Mousedown at 100, then click at 200 — dx > 5, should not emit
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 200, clientY: 300 }))
    expect(wrapper.emitted('prevPage')).toBeFalsy()

    // Also try vertical drag
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 350 }))
    expect(wrapper.emitted('prevPage')).toBeFalsy()
  })

  it('zoomStyle is applied to zoom-layer', () => {
    const wrapper = createWrapper()
    expect(wrapper.find('.double-zoom-layer').exists()).toBe(true)
  })
})
