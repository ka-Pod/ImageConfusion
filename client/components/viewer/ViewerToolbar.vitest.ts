import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import ViewerToolbar from './ViewerToolbar.vue'

function createWrapper(props = {}) {
  return mount(ViewerToolbar, {
    props: {
      currentPage: 0,
      totalPages: 10,
      mode: 'single',
      scrollDisplayMode: 'multi',
      hidden: false,
      ...props,
    },
  })
}

describe('ViewerToolbar', () => {
  it('shows page indicator', () => {
    expect(createWrapper().text()).toContain('1 / 10')
  })

  it('updates indicator on page change', () => {
    expect(createWrapper({ currentPage: 4 }).text()).toContain('5 / 10')
  })

  it('applies hidden class', () => {
    expect(createWrapper({ hidden: true }).find('.hidden').exists()).toBe(true)
  })

  it('emits close on button click', () => {
    const w = createWrapper()
    w.find('.toolbar-btn-close').trigger('click')
    expect(w.emitted('close')).toBeTruthy()
  })

  it('shows toggle button only in scroll mode', () => {
    expect(createWrapper({ mode: 'scroll' }).findAll('button').length).toBeGreaterThan(1)
    expect(createWrapper({ mode: 'single' }).findAll('button').length).toBe(1)
  })

  it('emits toggleScrollDisplayMode', () => {
    const w = createWrapper({ mode: 'scroll' })
    w.findAll('button').forEach(b => {
      if (!b.classes().includes('toolbar-btn-close')) b.trigger('click')
    })
    expect(w.emitted('toggleScrollDisplayMode')).toBeTruthy()
  })
})
