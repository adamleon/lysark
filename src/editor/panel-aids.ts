/**
 * The editor panel's aids (docs/stage.md): H hides the slide text, so the
 * whole 3D view shows; C shows the deck on the classroom's 16:9 stage, scaled
 * to fit the panel with bars around it, so the text wraps and the view frames
 * as on the projector. Both only change how the panel shows the deck: nothing
 * is written, and the student file never has them. The classes they set are
 * styled in src/styles.css.
 */

/** the classroom stage's size in CSS pixels: the PDF export's, until the projector is measured */
export const CLASSROOM = { width: 1600, height: 900 }

export interface AidsState {
  textHidden: boolean
  classroom: boolean
}

/** what the aids need from the running deck, once it has started */
export interface AidsDeck {
  /** OrbitControls: their speeds follow the stage's scale */
  controls: { rotateSpeed: number; panSpeed: number }
  /** builds the slide's text and widgets again, for plots to take the new size */
  engine: { reshow(): void }
}

export interface PanelAids {
  readonly state: Readonly<AidsState>
  toggleText(): void
  toggleClassroom(): void
  /** the deck has started (or started again after a reload): apply the state to it */
  deckStarted(): void
}

/** how much the 16:9 stage is scaled to fit a window of this size (at most 1) */
export function classroomScale(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1
  return Math.min(1, width / CLASSROOM.width, height / CLASSROOM.height)
}

export function panelAids(opts: {
  /** the state the panel had before its last reload, if VS Code kept it */
  initial?: Partial<AidsState> | null
  /** the running deck, or null before it has started */
  deck: () => AidsDeck | null
  /** keep the state across the panel's reloads */
  remember: (state: AidsState) => void
  /** after a change: the hint says what is on */
  changed: () => void
}): PanelAids {
  const state: AidsState = {
    textHidden: opts.initial?.textHidden === true,
    classroom: opts.initial?.classroom === true,
  }
  const root = document.documentElement

  /** the stage's scale, and the orbit speeds that make a drag turn the view as much as at full size */
  const fit = (): void => {
    const scale = state.classroom ? classroomScale(window.innerWidth, window.innerHeight) : 1
    root.style.setProperty('--stage-scale', String(scale))
    const deck = opts.deck()
    if (deck) {
      deck.controls.rotateSpeed = 1 / scale
      deck.controls.panSpeed = 1 / scale
    }
  }

  const apply = (): void => {
    root.classList.toggle('lysark-text-hidden', state.textHidden)
    root.classList.toggle('lysark-classroom', state.classroom)
    fit()
  }

  window.addEventListener('resize', fit)
  apply()

  const change = (): void => {
    opts.remember({ ...state })
    opts.changed()
  }

  return {
    state,
    toggleText() {
      state.textHidden = !state.textHidden
      apply()
      change()
    },
    toggleClassroom() {
      state.classroom = !state.classroom
      apply()
      // the stage's layout size changed: plots size once, so build the slide again
      opts.deck()?.engine.reshow()
      change()
    },
    deckStarted() {
      fit()
    },
  }
}
