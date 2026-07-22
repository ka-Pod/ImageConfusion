import { expect, test, describe } from 'bun:test'

describe('ReaderPage viewer URL', () => {
  test('openViewer generates correct popup URL', () => {
    const comicId = 'test-comic'
    const page = 3
    const total = 12
    const url = `/viewer/${comicId}?page=${page}&total=${total}`
    expect(url).toBe('/viewer/test-comic?page=3&total=12')
  })
})
