import type PhotoSwipe from 'photoswipe'

export function handleWheel(e: WheelEvent, pswp: PhotoSwipe): void {
  e.preventDefault()
  if (e.ctrlKey) {
    const ratio = e.deltaY < 0 ? 1.1 : 0.9
    const currentZoom = pswp.currSlide?.currZoomLevel ?? 1
    pswp.zoomTo(ratio * currentZoom, { x: e.clientX, y: e.clientY })
  } else {
    if (e.deltaY < 0) pswp.prev()
    else pswp.next()
  }
}

export function buildViewerUrl(comicId: string, page: number, total: number): string {
  return `/viewer/${comicId}?page=${page}&total=${total}`
}
