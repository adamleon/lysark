# Finding your way in slides.md: extension 0.4.0

How the Lysark extension helps you find your way in a lecture's `slides.md` in VS Code. Written
for the author.

The problem (2026-11-12): while scrolling through a lecture's `slides.md` it is hard to tell
which slide you are on and where one slide ends and the next begins, and on each slide the
settings block takes up more room than the text. The author's choice (2026-11-13), after a
prototype in VS Code for the web: the file stays Markdown in VS Code's own Markdown editor, a
plugin for VS Code's Markdown extension keeps the settings out of its outline, the settings
blocks are folded when the file opens, and Lysark adds no slide list of its own.

Built 2026-11-13 as extension 0.4.0, then corrected after a code review and a hands-on test
(2026-11-13 and 14), and released on 2026-11-14; the author tried it in github.dev on
Baneplanlegging the same day. It needs no engine change.

## What you see

All of this is for a lecture's `slides.md`: a file `lectures/<name>/slides.md` in a Lysark
course (a `package.json` above it that depends on lysark, as for the preview), or in the
engine's own repository (its demo lecture). Any other file is left as it is, among them the
course's `README.md` and a `slides.md` that belongs to another slide tool (Slidev's and Marp's
decks are often called `slides.md`, and their slides are separated by bare `---` lines that
Lysark would read as settings).

- **The settings are folded.** The first time a lecture opens in an editor, each slide's
  settings block, from its opening `---` to its closing `---`, is folded to one line that reads
  `--- ⋯`. Click the ⋯ to open one; Go to Line into a block opens it too. Typing and saving fold
  nothing back, and a view the preview saves into a folded block (V) leaves it folded.
- **After that, VS Code keeps the folds as you left them.** Opening the file again, or
  reloading the window, shows each block folded or open as it was. So a slide you add keeps its
  settings open until you fold them (the fold arrow beside the line number, or the command
  below). A new lecture, whose file had no slide to fold when it opened, folds its settings from
  the next time it opens; until then they stay open, so the slide you are typing doesn't fold
  under the cursor.
- **Lysark: Fold or Unfold Slide Settings** (F1) folds every block if one on screen has its
  settings open, and otherwise opens every block. With no block on screen (in a long slide) it
  does the opposite of what it did last, starting by opening them (by folding them in a lecture
  that had nothing to fold when it opened).
- **Each slide starts with a separator:** a line across the text above the slide's opening
  `---`, the slide's number and id after it (`slide 4 · ptp`, or `slide 4` for a slide without
  an `id:`), also when the block is folded, and a mark in the scroll bar.
- **The outline is the slides' own headings.** The Outline view, the breadcrumbs above the
  text, Quick Outline (Ctrl+Shift+O) and sticky scroll show `# Baneplanlegging` and its 15
  slide titles. Before, they showed 24 headings, among them YAML comments and settings lines.
- The first lecture you open after starting VS Code shows its settings for about a second before
  they fold: VS Code waits for the Markdown extension's language server to start. A lecture
  opened after that folds within half a second, and one opened again is folded at once.
- If the file changed outside the window (a `git pull`, an edit on github.com), the blocks
  below the change can come back open, and VS Code doesn't fold them again. The command folds
  them.

## How it works

The code is `extension/src/navigation.ts` (the VS Code side) and `extension/src/slide-blocks.ts`
(finding the blocks, tested on its own).

**Which files.** A file counts as a lecture when its path ends in `lectures/<name>/slides.md`,
as the `lysark` command finds lectures, and a `package.json` above it depends on lysark (or is
the engine's own). Reading the `package.json` takes a moment; folding and separators wait for the
answer, but the plugin can't (see below), so until it comes the plugin counts a file at a
lecture's path as a lecture.

**The plugin.** VS Code's Markdown extension reads Markdown with a library called markdown-it,
and builds the Outline, the breadcrumbs, Quick Outline, sticky scroll and its own folding from
the headings markdown-it finds. To markdown-it a settings block is ordinary text, so a YAML
comment such as `# a full, deterministic starting configuration` is a heading, and so are the
settings lines just above a closing `---` (a line of text with `---` under it is Markdown's
other way to write a heading). Other extensions may add plugins to that markdown-it: Lysark says
so in its `package.json` (`"markdown.markdownItPlugins": true`) and hands the plugin over from
its `activate()`. The plugin sees each text before markdown-it reads it. If the text is exactly
the text of an open lecture, it blanks every settings block: each line from the opening `---`
to the closing `---` becomes empty. The text keeps its number of lines, so every heading stays
on its own line. Any other text is read as it is. The plugin gets only the text, not the file it
came from, which is why it compares the text with the open files.

The plugin and the folding belong together. Markdown makes a folding range for each heading's
section, and the false headings' sections cross the settings blocks. VS Code drops one of two
ranges that cross, so without the plugin 6 of Baneplanlegging's 15 blocks would not fold.

**Folding.** Lysark tells VS Code where each settings block is, as a folding range of the kind
"imports" (the kind programming languages use for the import lines at the top of a file).
VS Code folds such ranges if `editor.foldingImportsByDefault` is on, and Lysark turns it on for
Markdown files (`configurationDefaults` in its `package.json`). Markdown itself never makes
ranges of that kind, so other Markdown files get no new folds. VS Code folds them the first time
it has some to fold in an editor, and remembers that with the editor's other state (where you
were, what was folded), which it keeps when the editor closes. That is why a block you open
stays open, also after the file is opened again, and why a slide you add stays open.

One exception: in a file opened with nothing to fold (a new lecture), "the first time VS Code
has some to fold" would be the moment you finish typing the first slide's closing `---`; the
block would fold with the cursor in it and the cursor would jump to its first line. So Lysark
makes its ranges the "imports" kind only in a file that had a block to fold when it opened; in
any other file they are plain folding ranges, which VS Code never folds by itself.

An empty settings block (`---` right after `---`) has nothing to fold. The command uses
VS Code's own fold and unfold commands on every block. (VS Code's Toggle Import Fold would flip
each block on its own, so after you opened one by its ⋯ it would open all the others and fold
that one.)

**Separators.** A decoration on each slide's opening line: a 2-pixel line along its top, the
label after the `---`, and a mark in the scroll bar. It uses VS Code's theme colours (the colour
of links for the line, of descriptions for the label), so it follows the VS Code theme; the
rule that colours come from the tokens in `src/styles.css` is about the slides themselves. The
separators are drawn again 0.2 seconds after the typing stops.

**While you type a new slide.** Halfway through typing a new slide the compiler's rules go
wrong: the new opening `---` has no partner yet, so it pairs with the next slide's opening
`---`, and every body after it reads as settings and every settings block as a body. Often the
text then doesn't split into slides at all (the compiler would refuse it), but it can split
wrongly, for example when a later slide holds a code block with a `---` line; and an opening
code fence typed into a body swallows every slide after it until it is closed. So Lysark keeps
the settings blocks of the last text that split, wherever they still stand line for line, while
the text doesn't split, or splits without one of those blocks in a way only half-typed text
does: a `---` line of one of them has changed sides (an opening line now closes a block, as when
the new `---` pairs with the next slide's), or the text ends inside an open code fence. A
finished edit that makes a slide body text, such as a code fence put around a slide to show it
as an example, does neither, so it counts at once. The lone new `---` is blanked for the outline
too (by the compiler's rules it can only be a slide's first line), so the line of text above it
doesn't turn into a heading. The blocks after the new slide stay folded, keep their separators,
and the outline keeps their headings. In that moment the new slide's own lines are not hidden:
a YAML comment typed into its settings shows in the outline until its closing `---` is there.

A file that doesn't split into slides when it is opened (a half-typed slide that VS Code
restored, or text before the first `---`) is left as it is until it does: nothing tells its
bodies from its settings, and blanking a body would hide real headings. Once it splits, the
separators and the outline are there; its settings fold from the next time it opens, or with
the command.

## Limits and risks

- **The plugin takes a road VS Code doesn't document.** Plugins added with
  `markdown.markdownItPlugins` are documented for VS Code's Markdown preview. That the Outline
  and the rest use them too follows from how the Markdown extension is built: its language
  server asks the extension to parse each file, and the extension parses with the same
  markdown-it the plugins were added to (`extensions/markdown-language-features`,
  `src/client/client.ts`, the answer to `markdown/parse`). If VS Code changes that, the Outline,
  breadcrumbs, Quick Outline and sticky scroll go back to today's headings, and folding partly
  (the crossing ranges again); the separators keep working.
- **VS Code's own Markdown preview** of a lecture (not the Lysark preview) shows the settings
  blocks as empty lines, since it reads with the same markdown-it.
- **While typing**, as above; and the outline can show the old headings for a moment after a
  change, until VS Code asks again. The two signs of half-typed text can in principle be fooled
  by code examples that hold `---` lines further down: an opening code fence typed above them
  might then look finished, and until it is closed the blocks after it lose their folds (the
  command folds them again). Neither lecture tried (Baneplanlegging, the demo) has such code.
- **Remote windows in desktop VS Code** (a folder on another machine, in WSL, or in a container):
  Lysark prefers to run on your own computer, and the Markdown extension runs where the folder
  is, so the Markdown extension doesn't get the plugin. Then the outline shows the settings'
  headings, some blocks don't fold, and the fold command says it can't fold there (folding at
  the blocks' lines would fold slide text instead). Not tried.
- **A file at a lecture's path outside a Lysark course**, such as `lectures/<name>/slides.md` of
  another slide tool: its folding and separators wait for the `package.json` and are right, but
  if VS Code parses it before the `package.json` has been read, its outline can lack some
  headings until the first edit.
- **Files that aren't open.** Search for symbols in the whole workspace (Ctrl+T) also reads
  files that aren't open, and their settings still count as headings there.
- **Tried in VS Code for the web 1.147 Insiders** (the build `scripts/check-extension.mjs` pins)
  and by the author in github.dev; not yet in desktop VS Code, which has the same Markdown
  extension, nor with a High Contrast theme.
- `editor.foldingImportsByDefault` is on for every Markdown file. An extension that made
  "imports" folding ranges in Markdown would get them folded too; none is known.

## The preview opens on the cursor's slide (extension 0.4.1)

The hands-on test of 0.4.0 found that the Lysark preview opened on slide 1 even with the cursor
in slide 4, and went to slide 4 only once the cursor moved. The author asked for the change on
2026-11-27, and it is in extension 0.4.1, with no engine change.

**What you see.** ▷ (or Open Lysark Preview) opens the preview on the slide the cursor is in,
directly: slide 1 is never shown first. A cursor above the first slide's `---`, a file that
doesn't split into slides at that moment (a slide half typed), or a preview opened from the
Explorer's context menu on a file no editor shows, opens on slide 1, as before. ▷ on a preview
that is already open loads it again on the slide it shows where you went in the panel, not the
cursor's (below).

**How it is chosen.** `startingSlide` in `extension/src/logic.ts` (unit-tested in
`logic.test.ts`): the cursor's line, in the document's text as it is when the preview opens,
through the compiler's own `slideRanges` and `slideAtLine` (`src/compiler/slide-ranges.ts`),
the same rules the cursor-following and the separators use, so a `---` in a code block or a
slide's closing `---` counts as that slide. The cursor is the primary cursor of the editor
showing the document: the active editor if it does, else the first visible one
(`editorShowing`). It is read after the question whether to load the course's site, so a
cursor moved meanwhile counts. The preview keeps that slide as the one to show
(`Preview.slide`) and names it in the first files it sends (`lysark:source`'s `slide`); the
panel puts it into the page's address before the deck starts, and the deck starts on the slide
in the address. A cursor moved while the panel loads still changes the slide it starts on, as
before. Every engine from v2.3.0 does this with the first files, so it needs no engine change.

**▷ again keeps the slide you went to in the panel.** The panel follows each move of the cursor
to a slide it has, so it shows a slide other than the cursor's in two cases. One: you went there
in the panel itself (its arrow keys, its overview, a link). ▷ on an open preview is how you load
it again (to read the images again, say), and taking you back to the cursor would undo where you
went, so ▷ keeps that slide; moving the cursor once (an arrow key, a click in the text) brings the
panel to the cursor's slide. Two: the cursor is in a slide the panel doesn't have yet, one you
have just typed or are still typing. In 0.4.0 and 0.4.1 the panel stayed on the slide it showed,
also after Ctrl+S or ▷ gave it the new slide; from 0.4.2 ▷ and Ctrl+S show the cursor's slide
then (next section). A preview that never loaded starts, when ▷ retries it, on the cursor's slide,
since the cursor-following kept that slide while it waited.

## Following the cursor into a slide just typed (extension 0.4.2)

The review of 0.4.1 proposed it (above), and the author asked for it on 2026-11-28 ("yes, build
0.4.2"). It is in extension 0.4.2, with no engine change.

**What you see.** Type a new slide and press Ctrl+S: the preview loads afresh on the new slide,
directly, without showing the slide it was on first. ▷ does the same, and so does Ctrl+S pressed
again while the panel loads. If you choose a slide in the panel after typing (its arrow keys, its
overview, a link), or move the cursor to a slide the panel has, Ctrl+S and ▷ keep the panel where
it is, as before. A view, pose or object saved from the panel (V, P, a drag) counts as going
there in the panel too. The change you notice: Ctrl+S can switch the panel's slide.

It is the same for typing in a slide that is already there. The preview knows a slide by its
`id:` and its text, so a slide whose text you are changing is one the panel doesn't have until
you save it, with or without an `id:` (a change to its other settings, such as `camera:`, it
follows at once). So Ctrl+S after typing in slide 4 shows slide 4, also when you had gone to
another slide in the panel before you typed.

**How it works.** `CursorNote` in `extension/src/logic.ts` (unit-tested in `logic.test.ts`) keeps
the decisions; the Preview in `extension/src/extension.ts` calls it.

- *The note.* Each cursor move (typing too; not a move made by an edit, such as an undo or a view
  saved, which has no kind) goes through `cursorMove`: to a slide the panel's text has, the
  preview posts `lysark:goto` as before. A move into a slide the panel doesn't have, or in a text
  that doesn't split into slides right now (a slide half typed: which slide it is can't be told),
  is noted: the editor, the cursor's line, and the document's version. A move the panel follows,
  or one above the first slide, where there is no slide to show, forgets the note.
- *Ctrl+S and ▷* (also when they retry a preview that didn't load) find, while a move is noted,
  the slide the cursor is in now, in the very text they send: the primary cursor of the editor the
  move was noted in, while it still shows the document, or else the noted line if the document
  hasn't changed since (focus in the panel or in another file's editor, say). That is the aim.
  Above the first slide, or in a text that doesn't split, there is no slide, and the files name
  the panel's slide, as before: never slide 1. Every set of files sent while the aim stands names
  the aim's slide, found in that set's text by `matchSlide` (its `id:` and text), and the panel's
  slide when it isn't there. Each text sent keeps its own aim until the page shows it (at most 4,
  the newest first): a second Ctrl+S while the panel loads afresh for the first, after more
  typing in the new slide, has the page start with the first text, which lacks the slide as typed
  since, and then load afresh for the second, and each starts on its own aim. A Ctrl+S that sends
  nothing new (the files as last sent: Ctrl+S twice, out of habit) keeps the aim while those
  files are on their way to the page (it is loading or starting, a `shown` is still to come, or it
  refused them); a page that already shows them goes to the aim's slide at once.
- *What the page does with it.* A running page doesn't go to the slide the files name. For new
  text it answers `accepted`, the extension loads the panel afresh, and the files go again on its
  `ready`, to a page that puts their slide into its address before the deck starts (every engine
  from v2.3.0, the 0.4.1 road). So the deck starts on the new slide, with no navigation before.
  The aim was found when Ctrl+S was pressed, so typing on in the new slide while the panel loads
  doesn't lose it. A page that takes the files in place (only views, poses or objects' places
  changed, as after V) answers `shown` with the slide it stays on; then the extension posts a
  goto to the aim's slide, so Ctrl+S does the same either way. The `shown` of a text ends its aim
  and the older ones, and the note with them, unless a newer move was noted meanwhile (you went
  on typing in the new slide) or a newer aim, still on its way, came from it: that one stays for
  the next Ctrl+S. A move made while the panel loads afresh counts against the text the old page
  showed, which may lack the slide; at each `shown` a noted move is tried again against the text
  shown (`recheck`), and if that text has the cursor's slide, the panel goes there and the note is
  done, as for any move it follows.
- *The panel's slide across a reload* (wrong from 0.2.0, fixed in 0.4.3). Without an aim, the
  files name the panel's slide. It counts in the text the page shows or, from a new page's
  `ready` until its `shown`, in the text that page starts with. A second Ctrl+S with new text
  while that page is starting has it answer `accepted` before its `shown`, and the panel loads
  afresh again. The slide still counted in the text that page was starting with, but the next
  page's files read it as counted in the text shown before. If the first save had added or
  removed a slide above it, the deck started a slide off. Now the slide keeps counting in the
  text being started until the next page's `ready` (the Preview's `booting` stays across the
  reload), and every set of files reads it from that text.
- *A slide chosen in the panel.* The page sends `lysark:slide` on every change of its address,
  also those the extension's own gotos cause. So the extension keeps the gotos it posted (up to
  16, and none from before the page said it had started: those went into its address, with no
  echo or one with the slide it started on) and takes a `lysark:slide` for one of them as its
  echo, not a choice, also when it comes after a later move was noted; one for the slide the
  extension believes the page is on (a page starting) is no news either. Any other forgets the
  note. (A goto that reaches the deck in the moment after it started, before its `shown` came,
  echoes its own slide and so counts as a choice: the note is forgotten, which errs on the
  panel's side.) So does an edit the panel asks for (V, P, Shift+V, Shift+P, a drag with M; with
  an engine before v2.4.0, V): you were working in the panel, on the slide it shows.
- *What doesn't use it.* Files sent with `slides.md` as last sent (a scene file saved, files
  created or deleted) never look at the cursor, which is in the document's text, not the one last
  sent; they name the aim's slide only if Ctrl+S or ▷ found one. Undoing or redoing an edit the
  panel made sends `slides.md` at once, as before, naming the panel's slide: an undo isn't Ctrl+S,
  and the note stays for the next one. A text refused for an error (the panel keeps its deck and
  says why) keeps the note and its aim: fixing it and saving again goes to the slide the cursor
  is in then, and a scene file saved that fixes it starts on the aim.
- *Engines.* The slide named in the files is all the page gets, and every engine from v2.3.0
  (messages version 2, which sends `slides.md` alone, and version 3) starts a page on it and
  answers `accepted` or `shown` as above; the v2.12.0 editor does exactly what v2.14.1 does
  (`scripts/check-extension.mjs`, below). So no engine change. One difference before v2.5.0:
  those engines report a slide reached by a link in the panel (or a change of its address) with
  the slide it left, so a link there doesn't count as a choice in the panel, and Ctrl+S goes to
  the cursor's slide anyway; its arrow keys and overview do count. The course was on v2.14.1
  then; it moved to v2.22.0 on 2026-12-04.

**Limits.** With `slides.md` in two editors, the cursor that counts is the one in the editor
where you last moved it, not the one you press Ctrl+S in: clicking another editor's tab doesn't
move a cursor, and never moved the panel. A cursor moved by an edit (an undo, a formatter on
save, another extension) isn't a move: the note stays, and Ctrl+S reads that editor's cursor
where the edit left it.

## Not built

Proposals for the author; none of these is in 0.4.0 to 0.4.3.

- **Fold every block each time the file opens.** Today VS Code folds the blocks the first time a
  lecture opens in an editor and then keeps the folds as you left them, which the prototype
  showed; a slide you add stays open until you fold it. If "folded every time the file opens"
  should hold for every block, also those you opened and those you added, Lysark could run the
  fold on every block whenever a lecture's editor opens. That throws away the folds as you left
  them, so it is the author's call.
- **Guessing the settings in a file opened half typed.** The hands-on test suggested pairing
  the `---` lines of such a file by whether the lines between them read as YAML settings. Not
  built: a body of nothing but headings reads as empty YAML (a Markdown heading is a YAML
  comment), so the guess would hide such a body's headings. The file is left as it is until it
  splits, which is what the plugin may always do.
- **The plugin in Remote windows.** With `"extensionKind": ["workspace", "ui"]` Lysark would run
  beside the Markdown extension on the remote side, and the plugin would reach it; the preview
  would then fetch the course site from the remote machine. Not tried.
- The preview opening on the cursor's slide, listed here for 0.4.0, is built in 0.4.1, and
  following the cursor into a slide just typed, proposed in the review of 0.4.1, in 0.4.2
  (above).

## How to check it

- **Unit tests:** `extension/src/slide-blocks.test.ts`, with the engine's tests
  (`npx vitest run --exclude ".claude/**"`): which paths are lectures; the blocks with `\n` and
  `\r\n` line endings and a byte order mark, a slide without an id, an empty block, a `---`
  inside a code block; a new slide half typed in the middle and at the end, a `---` typed under
  a line of text, a `---` typed where the text then splits wrongly, a code fence left open, a
  slide put inside a code fence; a file opened unfinished; when blocks are "imports"; what the
  command does with blocks on screen and without; and that the blanked demo lecture leaves
  markdown-it only the slides' headings. For 0.4.2, `extension/src/logic.test.ts`: a move into a
  new slide noted, and Ctrl+S then naming that slide until the panel shows it; a move followed,
  a slide chosen in the panel and an edit the panel makes forgetting it; the echo of the
  extension's own goto not taken for a choice, also after a later move was noted, a goto with
  no echo passed by a later one or ended by a choice, and the last 16 kept; a cursor above the
  first slide, and a text that doesn't split, never giving slide 1; a refused text keeping the
  note and its aim; a note alone naming nothing until Ctrl+S (only Ctrl+S and ▷ resolve it, in
  `extension.ts`, so files with `slides.md` as last sent never read the cursor); the slide found
  in a text sent that differs from the document; a second Ctrl+S while the panel loads, with
  nothing new (the aim kept, and a page that shows the files sent to it) and after more typing
  (each text on its own aim, the older ended with the newer's `shown`), one aim per text and at
  most 4; a page that took the files in place sent to the slide; a move noted after Ctrl+S kept,
  and followed once a text shown has its slide; the noted editor's cursor, or the noted line;
  and `\r\n` line endings. Each of 17 mutations of `CursorNote` fails them.
- **The real extension in VS Code for the web:** `node scripts/check-extension.mjs <editor dir>`
  starts by opening the demo lecture's `slides.md` and requires: every settings block folded
  (its opening `---` shown, its settings and closing `---` not, every other line shown); each
  slide's opening line labelled `slide N · id`; Quick Outline listing exactly the headings of
  the text without its settings blocks; the fold command opening every block, folding them all,
  folding them all after the ⋯ of one was clicked, and opening them again; a slide typed between
  the first two, a line at a time, staying open while every other block stays folded and the
  labels after it count on (without `SlideTracker` the blocks after it come back open); a
  `README.md` with a heading between two `---` lines, and a `slides.md` at the top of the course
  that splits by Lysark's rules, both keeping all their headings, with nothing folded and no
  separator; and the first slide typed into an empty `lectures/new/slides.md` staying open, with
  the cursor where it was typed and its separator drawn. Then (0.4.1) it puts the cursor into the
  body of the demo's slide `objects`, opens the preview, and requires the deck to start on that
  slide with no navigation before or after its start (the engine counts them), and the preview to
  follow the cursor back to slide 1. With the v2.12.0 editor too: it starts on the slide the
  first files name, as every engine from v2.3.0 does. Then (0.4.2), with the preview on slide 1:
  a slide typed after it, a line at a time (the preview stays on slide 1 meanwhile), then Ctrl+S,
  and Ctrl+S again once the page has the files, before it loaded afresh for them (the second
  sends nothing new; VS Code joins a Ctrl+S pressed while a save is on its way to the first):
  the preview loads afresh and starts on the new slide 2, with one navigation; another slide typed
  after that one, slide `control-loop` chosen in the panel, then Ctrl+S: the preview starts on
  `control-loop`, now one slide further down; another slide typed after it, then ▷: the new
  slide. Then the cursor goes into `control-loop`, which the preview follows. A slide is typed
  above it, the cursor goes back into it, and Ctrl+S is pressed. While the page loaded afresh for
  that is starting, another slide is typed after `control-loop`, the cursor goes back, and Ctrl+S
  is pressed again. The check holds the page there: its editor server keeps back the deck's
  script, `assets/main-*.js`, which a page fetches only once it has its files. The next page must
  start on `control-loop`, found in the newest text; before the fix it started on the slide
  after it. The typed slides are deleted again and the file saved (also when a page never settled,
  which skips the steps after it), and the deck must have its slides as before, the preview
  following the cursor back to slide 1. With the v2.12.0 editor too.
- **By hand, in github.dev on Baneplanlegging** (done for 0.4.0 on 2026-11-14): open
  `slides.md`. Every settings block is folded and each slide starts with its separator. The
  Outline view (in the Explorer) lists `# Baneplanlegging` and the 15 slide titles. Try the
  command, a click on a ⋯, V in the preview on a slide with its block folded (the block stays
  folded), and a new slide typed between two others (the blocks after it stay folded). For
  0.4.1: close the preview, put the cursor in slide 4, and press ▷: the preview opens on slide 4.
  For 0.4.2, with the preview open on slide 4: type a new slide after slide 4 (`---`, `id: test`,
  `---`, `## Test`) and press Ctrl+S, and again half a second later: the preview shows the new
  slide 5 (`## Test`), not slide 4 first. Type a line in it, click into the panel and press → (slide 6), click back into
  the text without moving the cursor (the tab), and press Ctrl+S: the preview stays on slide 6.
  Type a line in slide 5 again and press ▷: slide 5. Delete the test slide and save.
