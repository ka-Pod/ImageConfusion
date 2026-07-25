<script setup lang="ts">
import { useSettings, type ViewerMode, type ViewerOpenAs } from '../../composables/useSettings'

defineProps<{ visible: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { settings, updateSetting } = useSettings()

const modeOptions: { value: ViewerMode; label: string }[] = [
  { value: 'single', label: '单页浏览' },
  { value: 'scroll', label: '长条滚动' },
  { value: 'double', label: '左右双页' },
]

const openAsOptions: { value: ViewerOpenAs; label: string }[] = [
  { value: 'popup', label: '浏览器弹窗' },
  { value: 'dialog', label: '网站内弹层' },
]
</script>

<template>
  <Transition name="overlay-fade">
    <div v-if="visible" class="settings-overlay" @click.self="emit('close')">
      <Transition name="panel-slide">
        <div class="settings-panel">
          <div class="panel-header">
            <span class="panel-title">⚙️ 设置</span>
            <button class="close-btn" @click="emit('close')">✕</button>
          </div>

          <div class="panel-body">
            <section class="setting-group">
              <h3 class="group-title">阅读模式</h3>

              <label class="setting-label">大图阅读模式</label>
              <div class="option-row">
                <button
                  v-for="opt in modeOptions"
                  :key="opt.value"
                  class="option-btn"
                  :class="{ active: settings.viewerMode === opt.value }"
                  @click="updateSetting('viewerMode', opt.value)"
                >{{ opt.label }}</button>
              </div>

              <label class="setting-label">打开方式</label>
              <div class="option-row">
                <button
                  v-for="opt in openAsOptions"
                  :key="opt.value"
                  class="option-btn"
                  :class="{ active: settings.viewerOpenAs === opt.value }"
                  @click="updateSetting('viewerOpenAs', opt.value)"
                >{{ opt.label }}</button>
              </div>
            </section>

            <section class="setting-group">
              <h3 class="group-title">预加载</h3>
              <label class="setting-label">预加载页数 (0-10)</label>
              <input
                type="number"
                class="number-input"
                :value="settings.preloadPages"
                min="0"
                max="10"
                @input="updateSetting('preloadPages', Math.min(10, Math.max(0, Number(($event.target as HTMLInputElement).value) || 0)))"
              />
            </section>
          </div>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped>
.settings-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 1000;
  display: flex;
  justify-content: flex-end;
}

.settings-panel {
  width: 320px;
  max-width: 90vw;
  height: 100%;
  background: var(--bg, #fff);
  border-left: 2px solid var(--border, #ccc);
  box-shadow: -4px 0 12px rgba(0,0,0,0.1);
  display: flex;
  flex-direction: column;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 1.25rem;
  border-bottom: 2px solid var(--border, #ccc);
}

.panel-title {
  font-size: 1.1rem;
  font-weight: 700;
}

.close-btn {
  background: none;
  border: 2px solid var(--border, #ccc);
  font-size: 1rem;
  padding: 4px 10px;
  cursor: pointer;
}

.panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 1.25rem;
}

.setting-group {
  margin-bottom: 1.5rem;
}

.group-title {
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--muted-fg, #888);
  margin-bottom: 0.75rem;
}

.setting-label {
  display: block;
  font-size: 0.85rem;
  margin-bottom: 0.4rem;
  color: var(--fg, #333);
}

.option-row {
  display: flex;
  gap: 6px;
  margin-bottom: 1rem;
}

.option-btn {
  flex: 1;
  padding: 6px 8px;
  font-size: 0.8rem;
  border: 2px solid var(--border, #ccc);
  background: var(--bg, #fff);
  cursor: pointer;
  text-align: center;
}

.option-btn.active {
  background: var(--accent, #4A6FA5);
  color: #fff;
  border-color: var(--accent, #4A6FA5);
}

.number-input {
  width: 80px;
  padding: 6px 10px;
  border: 2px solid var(--border, #ccc);
  font-size: 0.9rem;
  text-align: center;
}

.overlay-fade-enter-active, .overlay-fade-leave-active {
  transition: opacity 0.15s;
}

.overlay-fade-enter-from, .overlay-fade-leave-to {
  opacity: 0;
}

.panel-slide-enter-active, .panel-slide-leave-active {
  transition: transform 0.2s;
}

.panel-slide-enter-from, .panel-slide-leave-to {
  transform: translateX(100%);
}
</style>
