# ScrollLayout Bugfix 4 — 缩放/键盘/间距修复

Date: 2026-07-26

## Bug 清单

| Bug | 根因 | 修法 |
|-----|------|------|
| 1. 缩放后页数跳 | zoom 改 margin → 卡片位置偏移 → `closestIdx` 变 | zoom 后 `scrollToPage(beforeZoomIdx)` |
| 2. 滑动条后键盘失效 | `fromScroll` 定时器挡住键盘触发的 watch | 键盘走 capture 小路绕过 watch，不碰 `fromScroll` |
| 3. 松开 Shift 重叠 | zoom 回 1× 时清空了 margin，原始 `scrollGap` 没恢复 | zoom 回退时恢复 `scrollGap` |
| 4. 连续键盘跳动 | watch 的 `fromScroll` guard 挡住后继按键 | 键盘走 capture 小路，每次按键都直接 scrollToPage |

---

## 修复方案

### Bug 1: zoom 后重新定位到缩放前页面

在 `handleWheel` Shift+zoom 分支中：

```typescript
if (e.shiftKey) {
  e.preventDefault()

  // 记录缩放前的当前页
  const beforeZoomIdx = (() => {
    if (!scrollContainer.value) return -1
    const scrollCenter = scrollContainer.value.scrollTop + scrollContainer.value.clientHeight / 2
    let closest = 0, minDist = Infinity
    for (const p of pagePositions) {
      const d = Math.abs((p.top + p.height / 2) - scrollCenter)
      if (d < minDist) { minDist = d; closest = p.index }
    }
    return closest
  })()

  const delta = e.deltaY > 0 ? -0.1 : 0.1
  zoomLevel = Math.max(0.5, Math.min(3, zoomLevel + delta))

  // 缩放 + margin 补偿（不变）
  // ...

  updatePagePositions()
  isZoomed.value = zoomLevel !== 1

  // zoom 后重新定位到缩放前的那一页
  if (beforeZoomIdx >= 0) scrollToPage(beforeZoomIdx)
  return
}
```

### Bug 2 + Bug 4: 键盘走 capture 小路，watch 不动

核心方案：**`onInternalKeyDown` 现在接所有箭头键**，不只是放大的。它直接调用 `scrollToPage` + `emit('update:currentPage')`，完全跳过 watch 和 `fromScroll`。

```typescript
function onInternalKeyDown(e: KeyboardEvent) {
  const key = e.key
  const isArrow = key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight'
  if (!isArrow) return

  // 走 Escape 放行（交给 ViewerContent）
  // 走 Esc 放行（交给 ViewerContent）
  if (key === 'Escape') return

  e.preventDefault()
  e.stopImmediatePropagation()  // ViewerContent 收不到键盘事件

  if (zoomLevel > 1.5 && scrollContainer.value) {
    // 放大微移
    isZoomed.value = true
    const step = scrollContainer.value.clientHeight * 0.3
    const delta = (key === 'ArrowDown' || key === 'ArrowRight') ? step : -step
    scrollContainer.value.scrollBy({ top: delta, behavior: 'smooth' })
    return
  }

  // 正常翻页：直接 scrollToPage + 通知父组件
  const forward = key === 'ArrowDown' || key === 'ArrowRight'
  const target = Math.max(0, Math.min(props.currentPage + (forward ? 1 : -1), props.totalPages - 1))
  scrollToPage(target)
  emit('update:currentPage', target)
  reconcileImages(target)
}
```

**改动要点：**
- `onInternalKeyDown` 不再只在 `zoomLevel > 1.5` 时拦截，全部箭头键都拦截
- `stopImmediatePropagation` 阻止 ViewerContent 的 `onKeyDown` 收到事件
- 不碰 `fromScroll` 和 `fromScrollTimer`——门卫的牌子留着
- `scrollToPage` 不承担键盘 vs 滚动区分责任

**防重复：** 加 `keyboardActive` 标记，键盘 handler 设标记，watch 跳过二次滚动：

```typescript
let keyboardActive = false

// onInternalKeyDown 中：
keyboardActive = true
scrollToPage(target)
emit('update:currentPage', target)
reconcileImages(target)

// watch：
watch(() => props.currentPage, (newPage) => {
  if (keyboardActive) {
    keyboardActive = false  // 键盘已经 scrollToPage 过，跳过
    return
  }
  if (fromScroll) {
    fromScroll = false
    return
  }
  scrollToPage(newPage)
  reconcileImages(newPage)
})
```

对比原 fix 中错误的 scrollToPage 摘牌方案：

```typescript
// ❌ 错误：别在 scrollToPage 里摘牌
function scrollToPage(index: number) {
  fromScroll = false  // ← 不要！门卫的牌子别碰
  if (fromScrollTimer) clearTimeout(fromScrollTimer) // ← 不要
  // ...
}
```

watch 保持原样，`fromScroll` guard 继续保护手动滚动：

```typescript
watch(() => props.currentPage, (newPage) => {
  if (fromScroll) {
    fromScroll = false
    return
  }
  scrollToPage(newPage)
  reconcileImages(newPage)
})
```

### Bug 3: zoom 回退时恢复 scrollGap

在 zoom handler 的 else 分支中：

```typescript
// 不再是单纯的 card.style.marginBottom = ''
} else if (props.scrollDisplayMode !== 'single' && i < props.totalPages - 1) {
  card.style.marginBottom = props.scrollGap + 'px'  // 恢复原始间距
} else {
  card.style.marginBottom = ''
}
```

---

## 文件

| 文件 | 改什么 |
|------|--------|
| `client/components/viewer/layouts/ScrollLayout.vue` | 4 处 Bug 修复 |
| `client/components/viewer/layouts/ScrollLayout.vitest.ts` | 追加键盘交互 + zoom 行为测试 |

## 测试

### 新增测试（ScrollLayout.vitest.ts）

```typescript
describe('ScrollLayout keyboard navigation', () => {
  it('arrow down emits update:currentPage and scrolls', async () => {
    const wrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 5, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    // Should emit updated page
    expect(wrapper.emitted('update:currentPage')).toBeTruthy()
    expect(wrapper.emitted('update:currentPage')![0][0]).toBe(6)
  })

  it('arrow up emits update:currentPage with prev page', () => {
    const wrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 5, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(wrapper.emitted('update:currentPage')![0][0]).toBe(4)
  })

  it('does not go below page 0', () => {
    const wrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 0, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    expect(wrapper.emitted('update:currentPage')![0][0]).toBe(0)
  })

  it('does not go above last page', () => {
    const wrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 10, currentPage: 9, scrollGap: 16, scrollDisplayMode: 'multi' },
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(wrapper.emitted('update:currentPage')![0][0]).toBe(9)
  })
})

describe('ScrollLayout zoom behavior', () => {
  it('apply scale transform on Shift+wheel', () => {
    const wrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 3, currentPage: 0, scrollGap: 16, scrollDisplayMode: 'single' },
    })
    const container = wrapper.find('.scroll-container')
    container.trigger('wheel', { deltaY: -120, shiftKey: true })
    const imgs = wrapper.findAll('img')
    imgs.forEach(img => {
      expect(img.attributes('style')).toContain('scale(1.1)') // 0.1 step up
    })
  })

  it('disable snap when isZoomed is true', () => {
    const wrapper = mount(ScrollLayout, {
      props: { pageUrl: () => '', totalPages: 3, currentPage: 0, scrollGap: 16, scrollDisplayMode: 'single' },
    })
    const container = wrapper.find('.scroll-container')
    container.trigger('wheel', { deltaY: -120, shiftKey: true })
    const style = container.attributes('style') || ''
    expect(style).toContain('none') // scroll-snap-type disabled
  })
})
```

### 验证

```bash
bun test                     # 服务端无回归
cd client && bunx vitest run # 组件测试通过（含新增）

手动：
1. 放大后页数不跳
2. 滑动条拖到第 15 页 → 键盘能直接翻
3. 多页模式缩放后松开 Shift → 卡片不重叠
4. 连续按键盘 → 每下都动、不跳动
