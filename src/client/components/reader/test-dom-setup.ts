// DOM globals for tests using happy-dom
import { Window } from 'happy-dom'

const window = new Window()

const OriginalWheelEvent = window.WheelEvent

class CustomWheelEvent extends OriginalWheelEvent {
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
  clientX: number
  clientY: number

  constructor(type: string, eventInitDict?: WheelEventInit) {
    super(type, eventInitDict as unknown as Record<string, unknown>)
    this.ctrlKey = eventInitDict?.ctrlKey ?? false
    this.shiftKey = eventInitDict?.shiftKey ?? false
    this.altKey = eventInitDict?.altKey ?? false
    this.metaKey = eventInitDict?.metaKey ?? false
    this.clientX = eventInitDict?.clientX ?? 0
    this.clientY = eventInitDict?.clientY ?? 0
  }
}

globalThis.document = window.document as unknown as Document
globalThis.HTMLElement = window.HTMLElement as unknown as typeof HTMLElement
globalThis.WheelEvent = CustomWheelEvent as unknown as typeof WheelEvent
