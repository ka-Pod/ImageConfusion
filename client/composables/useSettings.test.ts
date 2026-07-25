import { expect, test, describe, beforeEach, beforeAll } from 'bun:test'

// In-memory localStorage mock for Bun test environment
const store = new Map<string, string>()
const mockLocalStorage: Storage = {
  getItem: (key: string): string | null => store.get(key) ?? null,
  setItem: (key: string, value: string): void => { store.set(key, value) },
  removeItem: (key: string): void => { store.delete(key) },
  clear: (): void => { store.clear() },
  get length(): number { return store.size },
  key: (index: number): string | null => {
    const keys = [...store.keys()]
    return keys[index] ?? null
  },
}

beforeAll(() => {
  globalThis.localStorage = mockLocalStorage as any
})

describe('useSettings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  test('returns default values when no settings saved', async () => {
    const { useSettings } = await import('./useSettings')
    const { settings } = useSettings()
    expect(settings.viewerMode).toBe('single')
    expect(settings.viewerOpenAs).toBe('popup')
    expect(settings.preloadPages).toBe(2)
  })

  test('updateSetting changes a value', async () => {
    const { useSettings } = await import('./useSettings')
    const { settings, updateSetting } = useSettings()
    updateSetting('viewerMode', 'scroll')
    expect(settings.viewerMode).toBe('scroll')
  })

  test('settings persist across composable instances', async () => {
    const { useSettings } = await import('./useSettings')
    useSettings().updateSetting('preloadPages', 5)
    const { settings } = useSettings()
    expect(settings.preloadPages).toBe(5)
  })

  test('resetSettings reverts to defaults', async () => {
    const { useSettings } = await import('./useSettings')
    const { settings, updateSetting, resetSettings } = useSettings()
    updateSetting('viewerMode', 'double')
    updateSetting('preloadPages', 10)
    resetSettings()
    expect(settings.viewerMode).toBe('single')
    expect(settings.preloadPages).toBe(2)
  })

  test('invalid localStorage JSON falls back to defaults', async () => {
    localStorage.setItem('image-confusion-settings', '{broken')
    const { useSettings } = await import('./useSettings')
    const { settings } = useSettings()
    expect(settings.viewerMode).toBe('single')
  })
})
