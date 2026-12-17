import { useEffect, useRef, useState } from "react"
import { useLocation } from "react-router-dom"

// Coming back to where you were in a list of cars.
//
// A page marks every car (card or table row) with `data-ad-name="<ad name>"` and puts `onClickCapture` from
// `useListSpot` on the list. When a car is clicked, the hook remembers (per history entry, in sessionStorage) which
// car it was, how far every scrollable box around it was scrolled, how many cars were loaded and whatever `extra` the
// page wants kept (its tab, filters, page number). Pressing Back returns to the same history entry, so the page reads
// that back (`saved`) to rebuild its state, and the hook scrolls every box to where it was once the list is on screen.

const PREFIX = "cos-list-spot:"

export interface ListSpot<T = unknown> {
  name: string
  /** scrollTop of each scrollable ancestor of the clicked car, nearest first, the page itself last. */
  scrolls: number[]
  /** how many cars were on screen. */
  count: number
  extra?: T
}

function read<T>(key: string): ListSpot<T> | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + key)
    return raw ? (JSON.parse(raw) as ListSpot<T>) : null
  } catch {
    return null
  }
}

// Every box around `el` that can scroll by itself (nearest first), then the window.
function scrollBoxes(el: Element): (HTMLElement | null)[] {
  const boxes: (HTMLElement | null)[] = []
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY
    if (oy === "auto" || oy === "scroll" || oy === "overlay") boxes.push(p)
  }
  boxes.push(null)
  return boxes
}

const positionOf = (box: HTMLElement | null) => (box ? box.scrollTop : window.scrollY)

/** What was saved for this history entry (read once). Call it first, to start the page's own state from it. */
export function useSavedSpot<T>(id: string): ListSpot<T> | null {
  const { key } = useLocation()
  const [saved] = useState(() => read<T>(`${id}:${key}`))
  return saved
}

export function useListSpot<T>({ id, saved, ready, extra }: { id: string; saved: ListSpot<T> | null; ready: boolean; extra: () => T }) {
  const { key } = useLocation()

  const onClickCapture = (e: React.MouseEvent) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-ad-name]")
    if (!card) return
    const spot: ListSpot<T> = {
      name: card.dataset.adName ?? "",
      scrolls: scrollBoxes(card).map(positionOf),
      count: document.querySelectorAll("[data-ad-name]").length,
      extra: extra(),
    }
    try {
      sessionStorage.setItem(PREFIX + `${id}:${key}`, JSON.stringify(spot))
    } catch {
      // storage full or blocked: the list simply opens at the top
    }
  }

  // Once the list is on screen, scroll back. The app resets scrolling to the top after a route change, so this waits a
  // moment and tries a few times (pictures and lists may still be growing).
  const started = useRef(false)
  const timers = useRef<{ frame?: number; timer?: number }>({})
  useEffect(() => {
    if (started.current || !ready || !saved) return
    started.current = true
    const find = () =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-ad-name]")).find((n) => n.dataset.adName === saved.name) ?? null
    let tries = 0
    const attempt = () => {
      const card = find()
      if (card) {
        let close = true
        scrollBoxes(card).forEach((box, i) => {
          const want = saved.scrolls[i]
          if (want === undefined) return
          if (box) box.scrollTop = want
          else window.scrollTo(0, want)
          if (Math.abs(positionOf(box) - want) > 2) close = false
        })
        if (close && tries > 0) return
      }
      if (++tries < 8) timers.current.timer = window.setTimeout(attempt, 80)
    }
    timers.current.frame = requestAnimationFrame(() => requestAnimationFrame(attempt))
  }, [ready, saved])

  useEffect(
    () => () => {
      if (timers.current.frame) cancelAnimationFrame(timers.current.frame)
      if (timers.current.timer) window.clearTimeout(timers.current.timer)
    },
    []
  )

  return { onClickCapture }
}
