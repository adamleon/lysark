import { describe, expect, it } from 'vitest'
import { compileLecture, IMAGE_TOKEN, MEDIA_ATTR } from './compile-slides'

/** one scene-less slide with this body */
const lecture = (body: string) => compileLecture(`---\nid: one\n---\n${body}\n`)
const html = (body: string) => lecture(body).slides[0].fragments.join('')

describe('video and audio in slides (docs/media.md)', () => {
  it('takes a <video> or <audio> with its file in src, which the build stores', () => {
    const out = lecture('<video src="videos/cell.mp4" controls loop></video>\n\n<audio src="audio/intro.m4a" controls></audio>')
    expect(out.media).toEqual([
      { src: 'videos/cell.mp4', kind: 'video', slide: 'one' },
      { src: 'audio/intro.m4a', kind: 'audio', slide: 'one' },
    ])
    const text = out.slides[0].fragments.join('')
    expect(text).toContain(`<video ${MEDIA_ATTR}="0" controls loop></video>`)
    expect(text).toContain(`<audio ${MEDIA_ATTR}="1" controls></audio>`)
    expect(text).not.toContain('src=')
  })

  it("makes a Markdown image of a video file a video with controls, its text the video's label", () => {
    const out = lecture('![The robot cell](videos/cell.webm)\n\n![](audio/intro.m4a)')
    expect(out.media.map((m) => [m.src, m.kind])).toEqual([
      ['videos/cell.webm', 'video'],
      ['audio/intro.m4a', 'audio'],
    ])
    const text = out.slides[0].fragments.join('')
    expect(text).toContain(`<video ${MEDIA_ATTR}="0" controls aria-label="The robot cell"></video>`)
    expect(text).toContain(`<audio ${MEDIA_ATTR}="1" controls></audio>`)
    expect(out.images).toEqual([])
  })

  it('stores a file once, however many slides show it', () => {
    const out = compileLecture('---\nid: a\n---\n![](v/x.mp4)\n\n---\nid: b\n---\n<video src="v/x.mp4"></video>\n')
    expect(out.media).toEqual([{ src: 'v/x.mp4', kind: 'video', slide: 'a' }])
    expect(out.slides[1].fragments.join('')).toContain(`${MEDIA_ATTR}="0"`)
  })

  it("builds a video's poster in as an image", () => {
    const out = lecture('<video src="v/x.mp4" poster="images/frame.jpg" controls></video>')
    expect(out.images).toEqual([{ src: 'images/frame.jpg', slide: 'one' }])
    expect(out.slides[0].fragments.join('')).toContain(`poster="${IMAGE_TOKEN}0"`)
  })

  it('leaves what is commented out alone, as for images', () => {
    expect(lecture('<!-- <video src="https://example.org/x.mp4"></video> -->\ntext').media).toEqual([])
  })

  it('refuses what the lecture file could not play, saying what to do', () => {
    expect(() => html('<video src="https://youtu.be/abc"></video>')).toThrow(
      "slides: slide 1 ('one'): the video 'https://youtu.be/abc' is a web address, which the downloaded lecture file can't play.",
    )
    expect(() => html('<video src="https://youtu.be/abc"></video>')).toThrow('link to it with a thumbnail, as for a YouTube video (docs/links.md)')
    expect(() => html('![talk](audio/talk.mp3)')).toThrow("'audio/talk.mp3' is an MP3, which isn't supported yet")
    expect(() => html('<audio src="audio/talk.mp3"></audio>')).toThrow('Save it as .m4a or .webm')
    expect(() => html('<video src="v/x.mov"></video>')).toThrow("'v/x.mov' isn't a video file the lecture can build in: a video is one of .mp4, .webm")
    expect(() => html('<video src="v/x.m4a"></video>')).toThrow("isn't a video file the lecture can build in")
    expect(() => html('<audio src="a/x.ogg"></audio>')).toThrow("'a/x.ogg' isn't an audio file the lecture can build in: audio is one of .mp4, .webm, .m4a")
    expect(() => html('<video controls></video>')).toThrow('a <video> needs its file in src, such as <video src="videos/x.mp4" controls></video>')
    expect(() => html('<video controls><source src="v/x.mp4"></video>')).toThrow('<source> isn\'t supported: give the <video> or <audio> its one file in src')
    expect(() => html('<iframe src="https://example.org"></iframe>')).toThrow("<iframe> can't be built into the lecture file; images, video and audio can")
  })

  it('keeps images as they were', () => {
    const out = lecture('![arm](images/arm.png)')
    expect(out.images).toEqual([{ src: 'images/arm.png', slide: 'one' }])
    expect(out.media).toEqual([])
  })
})
