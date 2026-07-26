import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import SingleLayout from './SingleLayout.vue'

function createWrapper(props = {}) {
  return mount(SingleLayout, {
    props: {
      src: '/page/0',
      totalPages: 10,
      currentPage: 0,
      ...props,
    },
  })
}

describe('SingleLayout', () => {
  it('renders image with correct src', () => {
    const wrapper = createWrapper()
    const img = wrapper.find('img')
    expect(img.attributes('src')).toBe('/page/0')
  })

  it('hides prev arrow on first page', () => {
    const wrapper = createWrapper({ currentPage: 0 })
    expect(wrapper.find('.nav-arrow--prev').exists()).toBe(false)
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(true)
  })

  it('shows both arrows on middle page', () => {
    const wrapper = createWrapper({ currentPage: 5 })
    expect(wrapper.find('.nav-arrow--prev').exists()).toBe(true)
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(true)
  })

  it('hides next arrow on last page', () => {
    const wrapper = createWrapper({ currentPage: 9, totalPages: 10 })
    expect(wrapper.find('.nav-arrow--next').exists()).toBe(false)
  })

  it('emits prevPage on left half click, nextPage on right half click', () => {
    const wrapper = createWrapper({ currentPage: 5 })
    const el = wrapper.find('.single-wrapper').element as HTMLElement
    el.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        x: 0,
        y: 0,
      } as DOMRect)

    // Click on left half
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 100, clientY: 300 }))
    expect(wrapper.emitted('prevPage')).toBeTruthy()

    // Click on right half
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 700, clientY: 300 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 700, clientY: 300 }))
    expect(wrapper.emitted('nextPage')).toBeTruthy()
  })

  it('does not navigate after drag (dx > 5)', () => {
    const wrapper = createWrapper({ currentPage: 5 })
    const el = wrapper.find('.single-wrapper').element as HTMLElement
    el.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        x: 0,
        y: 0,
      } as DOMRect)

    // Drag: mousedown at (100, 100), click at (110, 100) — dx = 10 > 5
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 100, clientY: 100 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 110, clientY: 100 }))
    expect(wrapper.emitted('prevPage')).toBeUndefined()
    expect(wrapper.emitted('nextPage')).toBeUndefined()
  })

  it('does not navigate after drag (dy > 5)', () => {
    const wrapper = createWrapper({ currentPage: 5 })
    const el = wrapper.find('.single-wrapper').element as HTMLElement
    el.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 800,
        height: 600,
        right: 800,
        bottom: 600,
        x: 0,
        y: 0,
      } as DOMRect)

    // Drag: mousedown at (400, 100), click at (400, 110) — dy = 10 > 5
    el.dispatchEvent(new MouseEvent('mousedown', { clientX: 400, clientY: 100 }))
    el.dispatchEvent(new MouseEvent('click', { clientX: 400, clientY: 110 }))
    expect(wrapper.emitted('prevPage')).toBeUndefined()
    expect(wrapper.emitted('nextPage')).toBeUndefined()
  })
})
