# Reader & Settings Module Design

Date: 2026-07-25

## Problem

1. **ReaderPage scrollbar**: `/gallery/:id/reader` displays one comic page at a time, but the layout overflows vertically causing an unwanted scrollbar.
2. **No settings module**: Viewer popup (`/viewer/:comicId`) is always single-page PhotoSwipe — no way to switch to scroll/continuous or double-page layout. No settings to control reading behavior.
3. **Code rot**: `server/src/config.ts` has garbled/commented-out decorative separators; general cleanup needed.

## Scope

This design covers three tightly-coupled changes:
1. Fix ReaderPage CSS to eliminate scrollbar
2. Add a settings module (localStorage + composable) with per-viewer reading modes
3. Code cleanup (config.ts comments, directory touch-ups)

---

## 1. Settings Module

### Storage
- `useSettings` composable in `client/composables/useSettings.ts`
- Values persisted to `localStorage` under key `image-confusion-settings`
- Reactive via Vue `ref`, auto-save on change

### Settings Schema

| Key | Type | Default | Description |
|---|---|---|---|
| `viewerMode` | `"single" \| "scroll" \| "double"` | `"single"` | Reader layout for the viewer popup/dialog |
| `viewerOpenAs` | `"popup" \| "dialog"` | `"popup"` | Whether to open viewer as a window popup or an in-page Dialog overlay |
| `preloadPages` | `number` | `2` | Pages to prefetch ahead/behind current |

### Entry Points
- **Gallery page**: Gear icon (⚙️) in top-right corner of `GalleryPage.vue` → opens settings panel as a slide-out drawer or overlay
- **Reader page**: Small gear button in reader header → opens same settings panel (inline, not a separate route)

Settings panel has two sections:
1. **阅读模式** — Viewer mode selector (single / scroll / double) + open-as toggle (popup / dialog)
2. **预加载** — Preload page count (number input, 0-10)

---

## 2. ReaderPage Fix

### Current Bug
`ReaderPage.vue`:
- `.reader-page` has `min-height: calc(100vh - 100px)`
- `.reader-content` has `flex: 1` + `align-items: center`
- `.preview-scroll` has `overflow-y: auto`

This makes the container taller than the viewport, allowing scroll.

### Fix
- Remove `.preview-scroll` wrapper or set `overflow: hidden`
- Keep `ComicPage.vue`'s image styling (`max-height: 85vh`, `object-fit: contain`)
- Add `height: 100%` on `.reader-content` and `.preview-scroll` so they fill the available space
- Result: image scales to fit within viewport, no scrollbar

### Behavior
- Still one page at a time, keyboard/button navigation
- Click image → open viewer according to settings (`viewerOpenAs`):

```typescript
if (settings.viewerOpenAs === 'popup') {
  window.open(`/viewer/${comicId}?page=${index}&total=${total}`, ...)
} else {
  // Show Dialog overlay (Vue component, same format as ViewerPopupPage but as a modal)
}
```

---

## 3. Viewer Mode Expansion

Currently `ViewerPopupPage.vue` only supports PhotoSwipe single-page mode.

### Architecture

```typescript
type ViewerMode = 'single' | 'scroll' | 'double'
```

A `viewerMode` prop or route query parameter (`?mode=scroll`) controls which mode renders:

#### single (existing PhotoSwipe)
- Unchanged behavior
- PhotoSwipe with `preload: [settings.preloadPages, settings.preloadPages]`

#### scroll (new)
- Replace PhotoSwipe with a custom vertical scroll container
- Pages are rendered as `<img>` elements in a vertical list
- No pagination — user scrolls through continuously
- Load pages on-demand as they enter viewport (IntersectionObserver)
- Respects preloadPages for items just outside viewport

#### double (new)
- Two pages side-by-side
- For odd total pages, last page is centered
- Navigation: click left/right halves of the screen, or keyboard arrows
- Also uses IntersectionObserver for preloading adjacent spreads

### Dialog Mode
When `viewerOpenAs === 'dialog'`, wrap the viewer content in a Vue `<Dialog>` component instead of `window.open()`:
- Full-screen dark overlay
- Same features as popup (toolbar, mode switching, nav)
- Closes on Escape or close button
- Avoids browser popup blockers

---

## 4. Code Cleanup

### config.ts
- Replace garbled decorative comment characters (`閳光偓`) with clean ASCII separators
- Keep all logic unchanged

### Directory Structure
- No major restructuring — current layout is clean
- Minor: ensure `client/composables/useSettings.ts` follows existing composable patterns

---

## 5. Files to Modify / Create

| Action | File |
|--------|------|
| Create | `client/composables/useSettings.ts` |
| Create | `client/components/common/FullscreenDialog.vue` — full-screen overlay for viewer |
| Modify | `client/pages/ReaderPage.vue` — CSS fix + pass settings to viewer |
| Modify | `client/pages/GalleryPage.vue` — add gear icon + settings panel |
| Modify | `client/pages/ViewerPopupPage.vue` — support scroll/double modes |
| Modify | `client/components/reader/ComicPage.vue` — emit click to reader |
| Modify | `server/src/config.ts` — clean comments |
| Minor | `client/components/gallery/ComicCard.vue` — may need gear icon trigger |
| Minor | `client/pages/ComicDetailPage.vue` — pass settings to reader link |

---

## 6. Verification

- `bun test` — all existing tests pass (especially gallery-storage, gallery-routes, reader)
- Manual check: ReaderPage has NO scrollbar when viewing a comic
- Manual check: Click image → opens popup or dialog based on setting
- Manual check: Change setting in gallery → reflected in reader
- Manual check: Preload setting affects network requests
- Manual check: Viewer popup in scroll/double mode renders correctly
- Manual check: Settings persist across page refresh (localStorage)
- `ls tmp/` — no leftover test files
