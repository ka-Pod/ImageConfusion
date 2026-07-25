import type PhotoSwipe from 'photoswipe'

export function handleWheel(e: WheelEvent, pswp: PhotoSwipe): void {
  e.preventDefault()
  const slide = pswp.currSlide
  if (!slide) return
  if (e.ctrlKey) {
    const ratio = e.deltaY < 0 ? 1.1 : 0.9
    pswp.zoomTo(ratio * slide.currZoomLevel, { x: e.clientX, y: e.clientY })
  } else {
    slide.pan.y += -e.deltaY
    slide.applyCurrentZoomPan()
  }
}

export function buildViewerUrl(comicId: string, page: number, total: number): string {
  return `/viewer/${comicId}?page=${page}&total=${total}`
}
