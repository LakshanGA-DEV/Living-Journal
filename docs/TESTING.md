# Test results

89 of 89 browser checks passed on the production build, 22 December 2026. Chromium with a software renderer on a 2-core Linux machine, not a real phone or GPU. Unit and backend tests: 22 of 22, against a local Supabase-compatible backend (without a backend, 20 run and 2 are skipped).

The claude.ai copy was last checked before the latest sync fix, so it does not yet include that fix.

Raw data: [`test-results.json`](test-results.json).

## A. Character identity and animation

| Check | Result | Measured |
|---|---|---|
| face, skin and hair data identical across outfits | Pass |  |
| outfit colours really change | Pass |  |
| planted feet do not slide (mm per frame) | Pass | `0` |
| no page errors | Pass | `[]` |

## B. Daily wardrobe

| Check | Result | Measured |
|---|---|---|
| ten simulated days give ten outfits | Pass | `10` |
| same outfit after refresh | Pass |  |

## C. Time and room

| Check | Result | Measured |
|---|---|---|
| midday is the coolest light, evening much warmer | Pass | `{"noon": 1.34, "six_pm": 3.46}` |
| sun direction and shadows move | Pass | `[[-8.6, 6.6, -4.3], [8.1, 2.8, -7.9]]` |
| shoji screens and lamp come in at night, not at noon | Pass |  |
| night and noon differ | Pass |  |
| a time change glides (largest single-frame share of the change) | Pass | `0.032` |
| returns to the real clock (ms off) | Pass | `0` |
| time-lapse advances (simulated minutes in half a second) | Pass | `6` |

## D. Window and exterior

| Check | Result | Measured |
|---|---|---|
| clicking the window opens it; frame and handle move | Pass | `[0.9975212478233337, 1.5199669573686427]` |
| and closes it | Pass |  |
| dragging turns the view (radians) | Pass | `3.23` |
| a full turn and a look up to the sky are possible | Pass | `[6.72, 1.45]` |
| cars and motorcycles keep moving | Pass | `{"n": 13, "bikes": 5, "moved": 13, "speeds": [7.22, 8.54]}` |
| returns to the room | Pass |  |
| no page errors | Pass | `[]` |

## E. New writing session

| Check | Result | Measured |
|---|---|---|
| he walks to the chair (metres) | Pass | `6.15` |
| without teleporting (largest step per frame, metres) | Pass | `0.034` |
| the chair physically moves (metres) | Pass | `0.48` |
| he sits (pelvis height from, to) | Pass | `[0.6, 0.95]` |
| camera is at the page and the panel is open | Pass |  |
| pen in hand | Pass |  |

## F. Handwriting accuracy

| Check | Result | Measured |
|---|---|---|
| pen nib vs ink position, worst (mm) | Pass | `0` |
| nib touches the paper while inking: highest, lowest (mm) | Pass | `[0, 0]` |
| each new bit of ink starts at the pen tip (mm) | Pass | `0` |
| pause holds | Pass |  |
| resume continues | Pass |  |
| speed changes the pace (strokes in 2 s at 1x, 4x) | Pass | `[5, 23]` |
| written characters equal the input exactly | Pass |  |
| no character without strokes, none left over | Pass | `[155, 155]` |
| ink is on the page (share of page) | Pass | `0.0226` |
| live mode writes what is typed | Pass |  |
| other scripts get real strokes too | Pass |  |
| a 20,000-character entry lays out and stays responsive | Pass | `{"chars": 20000, "ms": 95, "pages": 31, "stepMs": 0.3}` |
| no page errors | Pass | `[]` |

## G. Drawing

| Check | Result | Measured |
|---|---|---|
| mouse draws | Pass |  |
| drawn line follows the pointer (mm) | Pass | `0` |
| camera did not move while drawing | Pass |  |
| line, rectangle and ellipse | Pass |  |
| he swaps to the chosen tool | Pass |  |
| undo and redo | Pass |  |
| eraser removes ink | Pass | `[0.01009, 0.00977]` |
| drawing survives a refresh unchanged | Pass |  |
| finger draws on a phone | Pass |  |
| two fingers zoom without leaving marks | Pass | `1.68` |
| stylus draws with pressure (first, last %) | Pass | `[10, 90]` |
| fingers stop drawing while a stylus is in use | Pass |  |

## H. Bookshelf

| Check | Result | Measured |
|---|---|---|
| saved into the chosen collection with tags | Pass | `{"d": true, "col": "Ideas", "tags": ["test", "desk"], "slot": true, "x": 2.05, "slots": 13}` |
| he is at the shelf and the book stands on it | Pass | `"Shelving the book"` |
| search finds it by its words | Pass |  |
| reopened at the desk with content intact | Pass | `{"seconds": 25}` |
| delete and restore | Pass |  |
| no page errors | Pass | `[]` |

## I. Cross-device persistence

| Check | Result | Measured |
|---|---|---|
| entries made before signing in come along | Pass |  |
| appears on the phone | Pass |  |
| phone edit arrives on the desktop | Pass |  |
| offline edit is kept and marked | Pass |  |
| and syncs after reconnecting | Pass | `"Edited with no network."` |

## J. Performance and stability

| Check | Result | Measured |
|---|---|---|
| scene logic per frame in the room (ms, this 2-core test machine) | Pass | `0.09` |
| camera never leaves the room in a full turn (x min,max z min,max) | Pass | `[-2.95, 2.62, -2.38, 2.97]` |
| no build-up after 20 window cycles and 3 more full round trips (geometries, textures) | Pass | `{"before": {"geo": 210, "tex": 48, "heap": 53}, "after": {"geo": 210, "tex": 48, "heap": 45}}` |
| draw calls and triangles in the room view | Pass | `{"calls": 339, "triangles": 553250}` |
| no page errors | Pass | `[]` |
| on a phone the pen stays in view above the panel (x, y, panel top) | Pass | `[207, 157, 405]` |
| phone: no page errors | Pass | `[]` |

## K. Extras: door, versions, backup, accessibility, fallback

| Check | Result | Measured |
|---|---|---|
| door opens and closes | Pass |  |
| lamp override holds against the clock | Pass |  |
| earlier versions are kept and can be restored | Pass |  |
| backup file restores a deleted library exactly | Pass |  |
| exports text and picture files (bytes) | Pass | `[6, 1235949]` |
| every control has a name for screen readers | Pass | `0` |
| keyboard focus is visible and starts in the page | Pass |  |
| no page errors | Pass | `[]` |
| reduced motion: still reaches the desk, camera cuts instead of gliding | Pass | `{"seconds": 17}` |
| without 3D graphics it explains itself instead of a blank page | Pass | `"The room could not open\n\nThis browser has 3D graphics (WebGL 2) turned off, so the room cannot be drawn. Your journal is still available in the library.\n\nYour e"` |

## L. Keyboard shortcuts

| Check | Result | Measured |
|---|---|---|
| W opens the window | Pass |  |
| K switches the lamp | Pass |  |
| arrows turn the view | Pass |  |
| + zooms | Pass |  |
| C opens and Esc closes the controls | Pass |  |
| O looks outside, Esc returns | Pass |  |
| N starts an entry; letters typed in the text box are not shortcuts | Pass |  |
| typing stays text | Pass |  |
| Space pauses his writing | Pass |  |
| no page errors | Pass | `[]` |
