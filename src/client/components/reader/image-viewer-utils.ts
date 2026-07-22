import type Viewer from 'viewerjs'

let preloadLinks: HTMLLinkElement[] = []

export function preloadAdjacent(index: number, urls: string[]): HTMLLinkElement[] {
  preloadLinks.forEach(link => link.remove())
  preloadLinks.length = 0
  for (let i = Math.max(0, index - 2); i <= Math.min(urls.length - 1, index + 2); i++) {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = urls[i]
    document.head.appendChild(link)
    preloadLinks.push(link)
  }
  return [...preloadLinks]
}

export function clearPreloadLinks(): void {
  preloadLinks.forEach(link => link.remove())
  preloadLinks.length = 0
}

export function handleWheel(e: WheelEvent, v: Viewer, _container: HTMLElement): void {
  e.preventDefault()
  if (e.ctrlKey) {
    const ratio = e.deltaY < 0 ? 0.1 : -0.1
    v.zoom(ratio, false, { x: e.clientX, y: e.clientY })
  } else {
    if (e.deltaY < 0) v.prev()
    else v.next()
  }
}
