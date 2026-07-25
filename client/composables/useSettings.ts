import { reactive } from 'vue'

export type ViewerMode = 'single' | 'scroll' | 'double'
export type ViewerOpenAs = 'popup' | 'dialog'

export type Settings = {
  viewerMode: ViewerMode
  viewerOpenAs: ViewerOpenAs
  preloadPages: number
}

const STORAGE_KEY = 'image-confusion-settings'

const defaults: Settings = {
  viewerMode: 'single',
  viewerOpenAs: 'popup',
  preloadPages: 2,
}

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...defaults }
    const parsed = JSON.parse(raw)
    return { ...defaults, ...parsed }
  } catch {
    return { ...defaults }
  }
}

function saveSettings(s: Settings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
}

// Module-level reactive singleton shared across all consumers
const state = reactive<Settings>({ ...defaults })

export function useSettings() {
  // Re-sync from localStorage on each call so latest persisted values are picked up
  Object.assign(state, loadSettings())

  function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    state[key] = value
    saveSettings({ ...state })
  }

  function resetSettings(): void {
    Object.assign(state, defaults)
    saveSettings({ ...state })
  }

  return {
    settings: state,
    updateSetting,
    resetSettings,
  }
}
