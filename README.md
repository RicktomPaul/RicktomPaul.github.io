# Ricktom Paul

Portfolio, live at https://ricktompaul.github.io/. Plain HTML, CSS and JavaScript with no build step and no requests to other servers.

- `index.html`, `record.css`, `record.js`, `opening.js`: home page
- `build.css`, `build.js`: the build animation and terminal panel, shared by every page
- `case.css`, `home.js`: case studies. `planner.css` and `planner.js` run the campus map
- `site.css`: colours, type and controls shared by every page
- `resume/resume.html`: source of the text-first résumé PDF; print it to Letter with no headers or footers

Links to one kind of evidence: `#software`, `#systems`, `#data`.

The opening lasts about 2.4 seconds and plays once per visit; the Replay button plays it again. The first screen starts as source code, then one line runs across it and leaves the finished page behind. The code on screen is the source of `opening.js` itself, drawn on a canvas at the screen's own resolution. Areas in the drawing are to scale: 1,545 KB, a 500 KB limit and 282 KB. The code under the drawing is simplified from the change it describes, not copied from the project.

It does not play with reduced motion, without JavaScript or from a direct link, and any input ends it. Those visitors see the finished page, which is also the still version. The words and buttons are on screen and usable throughout.

The opening uses no video.

## Every page builds itself

Blocks marked `data-build` are drawn as a dashed frame with their tag and measured size, then filled from the top. Blocks further down build when they are scrolled to. The panel at the bottom prints what the browser measured: files read, their sizes and times, and each block as it is placed. Log opens the full list; Replay builds the page again.

Headings, navigation and action buttons are never hidden, and any input completes the first build at once. With reduced motion, without JavaScript, when a script fails and in print, the finished page shows. To animate a new block, add `data-build="name"` to it.

## Scrolling drives the drawings

`scroll.js` measures how far each part has come up the screen, and `scroll.css` draws it: the blue square in the first drawing widens into the blue section, pipelines run from Problem to Result, the 100 requests are spent one by one, the campus routes are walked, data flows through the system diagrams, screenshots open and headings are written in. Scrolling back reverses it. With reduced motion, without JavaScript and in print, everything is shown finished.
