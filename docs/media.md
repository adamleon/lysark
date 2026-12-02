# Video and audio in the lecture file

Step 9 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), its second part
(built 2026-12-02; links and YouTube were the first, [links.md](links.md)). A lecture can show
video and audio files that are built into its one lecture file, so they play offline, from the
downloaded file, like everything else in it.

## Writing them

```markdown
<video src="videos/robot-cell.mp4" controls></video>

<audio src="audio/intro.m4a" controls></audio>

![The robot cell, filmed](videos/robot-cell.mp4)
```

- **`<video>` and `<audio>`** take their file in `src`, a path from the lecture folder as for an
  image (or into the course's `assets/`), and the attributes a browser knows: `controls`,
  `loop`, `muted`, `autoplay` (a browser plays by itself only what is `muted` too), `width`,
  and for a video `poster`, an image shown before it plays, built in like any image.
- **A Markdown image of a video file** is the video with controls, its text the video's label:
  `![The robot cell](videos/robot-cell.mp4)`. A `.m4a` this way is audio; a `.webm` is taken as a
  video, so write audio in WebM as `<audio src="…">`.
- **Formats:** video as `.mp4` (H.264, with AAC sound) or `.webm` (VP9, VP8 or AV1, with Opus);
  audio as `.m4a` (AAC), `.mp4` or `.webm` (Opus). These play in every current browser. MP3
  waits until it has been tried in Firefox ESR, which some students' computers still run: save
  it as `.m4a` or `.webm` (Audacity does both).
- **Not:** a video on the web (a YouTube video is a link with a thumbnail, [links.md](links.md)),
  `<source>` or `<track>` (one file, in `src`), or another page in an `<iframe>`.

A mistake stops the build with the slide, as for an image:

```
slides: slide 4 ('cell'): the video 'https://youtu.be/abc' is a web address, which the downloaded lecture file can't play. Save the video into the lecture folder (for example videos/), or link to it with a thumbnail, as for a YouTube video (docs/links.md)
slides: slide 4 ('cell'): 'audio/talk.mp3' is an MP3, which isn't supported yet (it is to be tried in Firefox ESR first). Save it as .m4a or .webm
cell/slides.md, slide 'cell': the video 'videos/cel.mp4' was not found (looked for …).
```

## On the slide

- The controls take clicks (the rest of a slide's text lets clicks through to the 3D view), but
  not in a reveal step not shown yet. A tap on a video on a phone doesn't change the slide.
- **Space** plays and pauses a video or audio whose controls were used last (it has the focus);
  the arrow and Page keys (and a presenter's clicker) still change the slide.
- **Leaving the slide pauses it**: a video playing when the slide changes stops, rather than
  being heard on from outside the page.
- A video is at most as wide as the text column and 60 % of the stage's height.

## The size limit

A lecture's video and audio together may be at most **100 MB** by default: the course can raise
it, or switch it off, in [lysark/course.yaml](course-files.md):

```yaml
media-limit: 200     # megabytes of video and audio per lecture; off for no limit
```

Over the limit, the build stops at the file that goes over it:

```
cell/slides.md, slide 'demo': with this video, the lecture's video and audio come to 140.2 MB, more than the course's limit of 100 MB (media-limit in lysark/course.yaml). Make the files smaller, or raise the limit there, such as media-limit: 200
```

What weighs against a higher limit (lysark-for-others-proposal.md, "Video and audio"):

- The lecture file is about 4/3 the size of its video, and the student downloads all of it. A
  560 MB lecture file (400 MB of video) opened in about 2 s in Chrome and Firefox on the
  author's PC, and joined the video in about 1 s more (2026-12-02); it hasn't been tried on an
  8 GB laptop, in Safari or on an iPad, which is why the default stays at 100 MB.
- GitHub refuses a push of any file over 100 MiB: a larger video needs Git LFS, which the
  course isn't set up for yet. GitHub Pages holds about 1 GB in all.

Making a video smaller: lower its resolution (720p is plenty on a projector) and its bit rate,
for example with HandBrake, or cut it shorter.

## How it works

- **The compiler** (`src/compiler/compile-slides.ts`) takes each `<video>` and `<audio>` (and a
  Markdown image of a video file), checks its file's type (`src/compiler/media-types.ts`), and
  writes `data-lysark-media="n"` in place of its `src`: the number of the file in the lecture's
  `media`, which it reports, as it reports images. Like everything in the compiler it never
  reads a file.
- **The build** (`vite-plugin-slides.ts`) finds each file as it finds an image, with the same
  rules for paths and letter case, stores each file once, and stops at the course's media-limit.
  It can't put the files into the page's script as it does images: the script is one string, and
  a browser's limit for one string (about 384 MiB in Chrome and Firefox) would be the limit for a
  whole lecture. So each file is stored **in pieces** after the page's script: base64 text in
  `<script type="application/octet-stream">` elements of 8 MiB each, which the browser keeps as
  text and never runs. `buildLecture` (`scripts/lectures.mjs`) writes them into the lecture file
  after Vite has built the page, reading each file a piece at a time
  (`scripts/media-pieces.mjs`), so the build never holds a whole video in one string either.
- **The page** (`src/overlay/media.ts`) joins a file's pieces into a `blob:` address the first
  time a slide shows it, with the loading indicator meanwhile, and then removes the pieces' text
  from the page, as the blob now holds the file. Every later slide showing the same file plays it
  from the same blob.
- **The offline check** (`lysark check`) still fails on any request the page makes, but one: a
  `blob:` the page made for a video or audio from its own pieces (the author's yes, 2026-11-30).
  A texture or a script from a `blob:` still fails, as it has since scene-file step 9. On each
  slide with video or audio the check waits for every file to load; one the browser can't decode
  logs an error, which fails the check, so course CI tries every video in its Chromium.
- **The PDF** (`lysark pdf`) shows a frame of each video, without its controls, a tenth of the way
  in (at most a second; the first frame if the file doesn't say how long it is), or its poster.
  A note under it names the file; audio is the note alone, the logo and the file's name, as the
  PDF can't play anything. The note is in the course's language ("Video: …, in the lecture file"
  / "Lyd: …, i forelesningsfilen").
- **The editor panel** can't play video or audio: its page has no `media-src` in its security
  policy, and changing that needs an extension release. It shows a placeholder naming the file
  ("video not played in the preview … it plays in the lecture file").
- **`lysark dev`** plays the files from the dev server, without pieces.

## Checked

- Unit tests: the compiler's tags, Markdown form and refusals (`src/compiler/media.test.ts`), the
  pieces (`scripts/media-pieces.test.mjs`), the build's list and limit (`vite-plugin-slides.test.ts`),
  the setting (`src/course/course-settings.test.ts`) and the panel's placeholder.
- The engine's test course (`test/course`) has an MP4 and a WebM video and audio as M4A and WebM
  (small clips recorded in the browser), and engine CI builds it with pieces of 3 KB, so each file
  is in several. `scripts/check-test-course.mjs` checks that each plays from a `blob:`, that the
  pieces leave the page, that Space plays a focused video and leaving the slide pauses it, and
  the PDF's frames and notes.
- By hand, 2026-12-02: the test course's files play in Chromium 149 and Firefox 151 from the
  lecture file, and in `lysark dev`; a lecture with a 400 MB file builds in 5 s to a 560 MB
  lecture file, which opens in about 2 s and joins the file in about 1 s in both.
