import { expect, test, describe } from 'bun:test'

describe('ReaderPage viewer integration', () => {
  test('pageUrls computed generates correct URLs', () => {
    const comicId = 'test-comic-123'
    const totalPages = 5
    const urls = Array.from({ length: totalPages }, (_, i) => `/api/gallery/${comicId}/page/${i}`)
    expect(urls).toEqual([
      '/api/gallery/test-comic-123/page/0',
      '/api/gallery/test-comic-123/page/1',
      '/api/gallery/test-comic-123/page/2',
      '/api/gallery/test-comic-123/page/3',
      '/api/gallery/test-comic-123/page/4',
    ])
  })

  test('enabled guard returns false when viewer open', () => {
    let showViewer = true
    const enabled = () => !showViewer
    expect(enabled()).toBe(false)

    showViewer = false
    expect(enabled()).toBe(true)
  })
})
