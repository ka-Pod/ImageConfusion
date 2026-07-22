import { expect, test, describe } from 'bun:test'
import { readFileSync } from 'fs'
import { resolve } from 'path'

describe('ComicPage', () => {
  test('template includes @click emit', () => {
    const source = readFileSync(resolve(__dirname, 'ComicPage.vue'), 'utf-8')
    expect(source).toContain("emit('click')")
    expect(source).toContain('@click="emit(\'click\')"')
  })
})
