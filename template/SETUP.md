# Setting up a computer for editing with a live preview

Lectures are written with the **Lysark extension**: a preview panel that shows a lecture's
slides and 3D scenes beside its `slides.md`. It works two ways:

- **In the browser (github.dev)**, with nothing installed. Use this on a shared or borrowed PC.
- **In desktop VS Code, with a clone** of this repo. This needs Git, but not Node.

Both need the internet: the panel loads the course's editor from the published site. A quick
fix without a preview needs no setup at all (see the [README](README.md#editing)).

## In the browser (github.dev)

### Once per browser

1. Open this repo on GitHub and press `.`, or change `github.com` to `github.dev` in its address.
   It is VS Code in the browser. If it asks you to authorize GitHub, allow it.
2. VS Code offers to install the recommended **Lysark** extension. Click **Install**, and when it
   asks, confirm that you trust the publisher, **Simply Wyvern**. If you missed the offer, open
   the Extensions view (the four squares on the left), search for `Lysark`, and click
   **Install**.

If the PC resets its browser between sessions, you get the offer again next time.

### Each time you work

1. Open a lecture's `slides.md` (`lectures/<name>/slides.md`) and click **▷** at the top right of
   the text. The first time in each browser, click **Load** when it asks about
   the course's site (`<account>.github.io`, the address in `package.json`'s `homepage`).
2. Edit. github.dev saves by itself, but the preview shows your changes only when you press
   **Ctrl+S**.
3. When you're done, save all files: click **☰** at the top left and choose **File > Save
   All**. Then commit: open the Source Control view (the branch icon on the left), write a short
   message, and click **Commit & Push**. The site updates about two minutes later.

On a shared PC, commit before you leave: github.dev keeps work you haven't committed in that
browser. Then sign out of GitHub in both places: in the editor, click the Accounts icon (the
person at the bottom left) and sign out there; on github.com, click your picture at the top right
and choose **Sign out**.

In **Firefox**, open the Command Palette with **F1** (Firefox keeps Ctrl+Shift+P for itself). In
a private window the panel needs Firefox 140 or later. In any window, the panel doesn't work if
Firefox blocks all third-party cookies and site data, as a school policy may; then use another
browser or another PC.

## In desktop VS Code, with a clone

### Once per computer

1. Install **Git** from https://git-scm.com. Accept the defaults. VS Code uses it to clone and to
   commit.
2. Install **VS Code** from https://code.visualstudio.com if you don't have it. If VS Code was
   open while you installed Git, close it (all its windows) and open it again, or it won't find
   Git.
3. In VS Code, press F1, run **Git: Clone**, paste this repo's address (the green **Code**
   button on its GitHub page gives it), and pick a folder. Open the folder when
   VS Code asks, and answer **Yes, I trust the authors**.
4. VS Code offers to install the recommended **Lysark** extension. Click **Install**, and confirm
   that you trust the publisher, **Simply Wyvern**. (Missed it: search for `Lysark` in the
   Extensions view.)
5. Tell Git who you are, or committing fails. Open a terminal (**Terminal > New Terminal**) and
   run these two lines, with your own name and the email address on your GitHub account:

   ```
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```

### Each time you work

1. **Pull first.** Click the sync icon (↻) next to `main` at the bottom left of the window and
   answer **OK** (or press F1 and run **Git: Pull**). Fixes made in the browser or on another
   computer aren't on this computer until you do.
2. Open a lecture's `slides.md` and click **▷** at the top right of the text. The first time on
   this computer, click **Load** when it asks about the course's site.
3. Edit, and press **Ctrl+S** to show your changes in the preview.
4. When you're done, run **File > Save All**. Open the Source Control view (the branch icon on
   the left), write a short message in the box at the top, and click **Commit**. If it asks
   whether to stage all your changes and commit them directly, click **Yes**. Then click **Sync
   Changes** and answer **OK**: that pushes your commit to GitHub. The first push on a computer
   opens a window asking you to sign in to GitHub; choose to sign in with your browser and approve
   it. The site updates about two minutes after the push.

## Using the preview

- The panel follows the cursor to the slide you're editing.
- The panel's own keys work after you **click in the panel**: V saves the camera view, J shows
  the joint sliders, P saves the robot's pose, M moves objects. The list button on the panel's
  title bar (**Scene Actions…**) shows the rest. Keys typed while the cursor is in `slides.md` go
  into the text.
- What the panel writes (V, P, a move with M) is a normal text change, in `slides.md` or, often,
  in a scene file in the lecture's `scenes/` folder that you don't have open; the status bar names
  the file for a few seconds. To undo it, open that file, click in its text and press Ctrl+Z
  there; Ctrl+Z in the panel doesn't undo it. Because the panel changes files you don't have open,
  run **Save All** before every commit.

More in the [README](README.md) and on the extension's page in the Extensions view.

## Optional: a preview without the internet

The panel needs the course's site. To preview with no connection, set up a clone as above and
also install **Node.js 24** from https://nodejs.org/en/download: pick v24 in the page's version
list, since it offers the newer 26 first and the course is built with 24. Then close VS Code (all
its windows) and open it again, so its terminal finds Node, and run in VS Code's terminal:

```
npm install
npm run dev
```

`npm install` downloads the Lysark engine the course uses, so it needs the internet. Run it again
after every pull: it is quick when nothing changed, and installs the new engine when the pull
moved the course to one. `npm run dev` then works without a connection: it prints an address
(usually http://localhost:5173) to open in the browser. If the course has more than one lecture,
pick one from the list; `npm run dev -- 01-example` opens one directly. The preview updates
every time you save `slides.md`. Stop it with Ctrl+C in the terminal.

On Windows, use a **Command Prompt** terminal: this repo opens new terminals as Command Prompt,
because on a new Windows PC PowerShell refuses to run npm ("running scripts is disabled on this
system"). If the terminal panel says **powershell** at its right, click the **∨** next to the
**+** and pick **Command Prompt**.
