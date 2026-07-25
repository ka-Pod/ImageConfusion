import { reactive } from 'vue'

export type ViewerMode = 'single' | 'scroll' | 'double'
export type ViewerOpenAs = 'popup' | 'dialog'

export type Settings = {
  viewerMode: ViewerMode
  viewerOpenAs: ViewerOpenAs
  preloadPages: number
  scrollGap: number
  scrollDisplayMode: 'single' | 'multi'
}

const STORAGE_KEY = 'image-confusion-settings'

const defaults: Settings = {
  viewerMode: 'single',
  viewerOpenAs: 'popup',
  preloadPages: 2,
  scrollGap: 16,
  scrollDisplayMode: 'multi',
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

// Module-level singleton
const state = reactive<Settings>(loadSettings())

// Throttled persist — at most 1 write per 150ms
let pendingSave: Settings | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

function schedulePersist(s: Settings): void {
  pendingSave = s
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    if (pendingSave) localStorage.setItem(STORAGE_KEY, JSON.stringify(pendingSave))
    pendingSave = null
    saveTimer = null
  }, 150)
}

export function useSettings() {
  function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    state[key] = value
    schedulePersist({ ...state })
  }

  function resetSettings(): void {
    Object.assign(state, defaults)
    schedulePersist({ ...state })
  }

  return {
    settings: state,
    updateSetting,
    resetSettings,
  }
}
