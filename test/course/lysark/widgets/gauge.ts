// The test course's own widget (docs/course-widgets.md): a bar that shows a channel of the slide's
// scene, its value or its setpoint or error, within a range the slide gives. It is written as a
// course writes one, against lysark/api alone, and engine CI builds it in the test course with the
// engine installed as a course installs it, and checks that it shows the cart's place. gauge.yaml
// beside it says what slides may write in it; its look is in the course's custom.css.
import { channelNamed, parseBinding, readField, themeColor, type WidgetBuilder } from 'lysark/api'

/** what a slide wrote, as the build checked it against gauge.yaml */
interface GaugeSpec {
  type: 'gauge'
  bind: string
  range: [number, number]
  label?: string
}

const buildGauge: WidgetBuilder<GaugeSpec> = (spec, ctx) => {
  const { channel: name, field } = parseBinding(spec.bind)
  // the build checked the name against the scene's description; the scene itself may still lack it
  const channel = channelNamed(ctx.scene()?.channels ?? {}, name)
  if (!channel) {
    console.warn(`gauge: the scene has no channel '${name}'`)
    return null
  }
  const el = document.createElement('div')
  el.className = 'gauge'
  const caption = el.appendChild(document.createElement('span'))
  caption.className = 'gauge-label'
  caption.textContent = spec.label ?? spec.bind
  const track = el.appendChild(document.createElement('div'))
  track.className = 'gauge-track'
  const bar = track.appendChild(document.createElement('div'))
  bar.className = 'gauge-bar'
  const value = el.appendChild(document.createElement('span'))
  value.className = 'gauge-value'

  const [min, max] = spec.range
  // the bar's colour read as it is drawn, so the print theme's is the PDF's
  const draw = () => {
    const now = readField(channel, field)
    bar.style.width = `${(100 * Math.min(1, Math.max(0, (now - min) / (max - min)))).toFixed(1)}%`
    bar.style.background = themeColor('--accent')
    value.textContent = now.toFixed(2)
  }
  // drawn now, so it shows the cart's place as soon as the slide's text is in, and then in each
  // frame, which runs as long as the slide's scene is shown
  draw()
  return { el, onFrame: draw }
}

export default buildGauge
