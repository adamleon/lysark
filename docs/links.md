# Links, and YouTube videos as a link with a thumbnail

The first part of step 9 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md)
(built 2026-11-30). Video and audio built into the lecture file, the rest of step 9, wait for the
author's yes to the offline check's `blob:` exception (see the proposal).

## Links

A link in a slide's text can be clicked: `[the course page](https://example.org)`. A link to a
web page opens in a new tab, which also works from the downloaded lecture file when the student
has internet; a link to another slide (`[back to the setup](#3)`) goes there. A tap on a link on
a phone opens it and doesn't change the slide.

A link in a reveal step that isn't shown yet can't be clicked, and a link follows a click only
when the press began on it: the tap on a phone that reveals a step doesn't open a link the step
puts under the finger.

In the editor panel, VS Code handles link clicks: a link to a slide goes there (the editor
runtime follows it), and a link to a web page opens through VS Code's own question whether to
open the site.

Before, nothing in a slide's text could be clicked: the text lets clicks through to the 3D view,
so orbiting works over it, and only the widget box took clicks. Now links take them too
(`.slide-content a` in src/styles.css); the rest of the text still lets clicks through. The
overlay (`src/overlay/overlay.ts`) gives links to web pages `target="_blank"` and
`rel="noopener"`, and src/main.ts leaves taps on links out of tap navigation.

## A YouTube video

A YouTube player can't play in the downloaded lecture file, even with internet: YouTube needs the
address of the page it plays in, and a page opened from a file has none ("Error 153", tested in
Chromium and Firefox; the proposal has the details). The author's choice (2026-11-30): a link with
a thumbnail. In Markdown that is a linked image:

```markdown
[![The robot cell, filmed](images/cell-video.jpg)](https://www.youtube.com/watch?v=…)
```

The image is built into the lecture file like any other, so it shows offline too; a click opens
the video on YouTube in a new tab. A linked image that goes to youtube.com or youtu.be gets a
round play mark over it, in the theme's colours; a browser without CSS `:has()` (Firefox before
121, so ESR 115) shows the image without the mark, and the link still works. There is no "Watch
on YouTube" label and no logo when there is no image: a plain link (`[Watch it on
YouTube](https://…)`) does without a thumbnail. The thumbnail is an image of your own (a
screenshot of the video, say), never YouTube's own thumbnail address, which would be a request
from the lecture file that the offline check refuses and that shows nothing offline. In the PDF
the thumbnail shows with its play mark, without the link. The demo's last slide has one.
