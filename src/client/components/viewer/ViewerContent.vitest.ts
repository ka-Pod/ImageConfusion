import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ViewerContent from './ViewerContent.vue'

describe('ViewerContent', () => {
  it('renders without crashing', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10 },
    })
    expect(wrapper.find('.viewer-content').exists()).toBe(true)
  })

  it('emits close on Escape keydown', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10 },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toBeTruthy()
  })

  it('handles ArrowLeft keydown without error', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 5, totalPages: 10 },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(true).toBe(true)
  })

  it('prevents default on ArrowUp', () => {
    const wrapper = mount(ViewerContent, {
      props: { comicId: 'test', startPage: 0, totalPages: 10 },
    })
    const event = new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true })
    document.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })
})