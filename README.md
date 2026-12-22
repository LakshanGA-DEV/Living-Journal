# The Living Journal

[![MIT License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

I wanted a journal that feels like a place, not a text box. When I write something, a young man walks to his desk, pulls out the chair, sits down and writes it by hand, one stroke at a time. The light in the room follows my real clock, and every entry becomes a book on the shelf.

![The room before sunset](docs/screenshots/full-room.jpg)

| Writing at night | At the desk |
|---|---|
| ![Night writing](docs/screenshots/night-writing.jpg) | ![At the desk](docs/screenshots/at-the-desk.jpg) |

| Bookshelf | Phone |
|---|---|
| ![Bookshelf](docs/screenshots/bookshelf-shelving.jpg) | ![Phone](docs/screenshots/mobile-writing.jpg) |

## How this was built: AI-assisted, human-directed

This project was built **with AI assistance**. I want it to be obvious which parts are my own work.

| Work | Who |
|---|---|
| The idea, the brief, the room and character references, and the direction to keep the character true to my reference sheet | Me |
| The app code, the 3D asset pipeline, the tests and the first draft of this README | AI-assisted: Claude (Anthropic) |

The screenshots are unedited captures of the running app.

## Tech stack

Vite, React, TypeScript, Three.js, zustand, IndexedDB (`idb`), optional Supabase, Vitest, Playwright, and Python with Blender (`bpy`) for the assets.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check, then build to dist/
npm run preview    # serve dist/
```

It works at once with no account: entries are saved in the browser. `dist/` is a static site (about 12 MB), so any static host works: Vercel, Netlify, Cloudflare Pages or GitHub Pages. Paths are relative, so a sub-folder is fine. If a host refuses `.glb` files, run `npm run glb:json` after the build and the app uses base64 copies instead.

## Accounts and sync (optional, Supabase)

1. Create a Supabase project and run `supabase/schema.sql` in its SQL editor. It is safe to run twice.
2. Copy `.env.example` to `.env.local` and fill in the project URL and the **anon** key. Never use the `service_role` key.
3. In Authentication, set your site URL and decide whether emails must be confirmed. Real email delivery needs an SMTP provider there.
4. Rebuild.

Row-level security lets each person read and write only their own rows. Saves go through `save_document`, which refuses to overwrite a newer version. When two devices edit the same entry offline, both copies are kept.

## How it is built

| Folder | What is in it |
|---|---|
| `src/engine` | Three.js world: `world` (director), `character` and `rig` (animation, IK), `ink` and `paper`, `camera`, `sky`, `exterior`, `books` |
| `src/lib` | Pure logic: `clock`, `solar`, `strokes` (handwriting layout), `skeleton` (strokes for other scripts), `writer`, `wardrobe` |
| `src/data` | `library` (IndexedDB, versions, trash, merge), `remotes` (Supabase, hosted copy), `auth` |
| `src/ui`, `src/app.ts` | React interface and app state |
| `supabase` | Table, policies, save function |
| `pipeline` | Python and Blender scripts that made the 3D assets |
| `tests`, `tools` | Unit, backend and browser tests |

- **Handwriting.** Text becomes real pen strokes from single-line fonts. The pen tip is locked to the stroke being inked and the arm follows by inverse kinematics.
- **Light.** Five light layers (sky, sun bounce, warm lamps, night lamps, desk lamp) are baked in Blender and mixed live from the sun's height, so changes are gradual.
- **Character.** A MakeHuman body, fitted to four reference views by facial landmarks. The face and hair textures are projected from those views.

Name, window direction, default location and autosave timing are in `src/config.ts`.

### Rebuilding the 3D assets

Not needed to run the app: the finished files are in `public/assets`. The four face reference images are **not** in this repo, so the face steps (`fitmulti.py`, `hairshell.py`, `facetex.py`) need your own `front.png`, `tq.png`, `left.png` and `back.png` in `pipeline/ref/`, with matching camera and landmark settings. To rebuild, install `bpy numpy scipy opencv-python cairocffi pillow`, download MakeHuman's data and MPFB2, and point `LJ_TP` at them. Then, in `pipeline/`:

```bash
python fitmulti.py && python hairshell.py && python facetex.py && python build_char.py
python textures.py && python build_room.py && python bake_light.py 1536 256
python build_vehicles.py
```

The small script that turned the SVG pen fonts into `assets/fonts/*.json` was not kept.

## Tests

```bash
npm test                         # logic and storage
npm run backend:local            # local Postgres + Supabase Auth + PostgREST (binaries needed, see the script)
LJ_BACKEND=http://127.0.0.1:54321 npm test
APP="http://localhost:4173/?debug" APP_CLOUD="<build with a backend>/?debug" npm run test:e2e
```

Set `CHROME` to your Chromium path for the browser tests. Results of the last full run on the production build, with measured values, are in [`docs/TESTING.md`](docs/TESTING.md).

## What is complete

Every item was tested in a real browser unless listed under the limits below.

- Room, 360° orbit, door, window that opens, shoji screens, lamp (automatic, with override)
- Real local time, sunrise and sunset, clouds, rain, stars, time preview and time-lapse
- Street with cars and motorcycles, full turn and look up
- One character: idle, walk, turn, pull the chair, sit, write, draw, stand, shelve and fetch books; ten daily outfits
- Handwriting: write when done or live, pause, speed, finish now, five hands, pen colour, thickness, paper
- Drawing: pens, eraser, shapes, undo, redo, mouse, touch, stylus pressure
- Library: collections, tags, search, sort, trash, earlier versions, backup file, text and picture export
- Accounts, private sync, offline edits, conflict copies
- Phone layout, keyboard shortcuts, reduced motion, message when 3D is unavailable

## Known limits

- **Speed is not measured on real devices.** Testing used a software renderer. The app lowers its own quality when frames are slow, but frame rates on phones, tablets and laptops still need checking. The room view draws about 340 objects and 560,000 triangles.
- **Not tried on real iPhones, iPads, Android phones or Safari.** Phone tests used Chromium's phone emulation, and stylus tests used simulated pressure.
- **Live push between devices is untested.** The Supabase realtime channel had no local server to test with. The app also syncs on focus, on reconnect and every 45 seconds. Syncing itself, including after working offline, is tested.
- **Supabase was tested locally, not on a hosted project.** Email confirmation and password-reset delivery are untested.
- **Weather is simulated** and labelled so in the app. It is not your local weather.
- **The face** matches the reference sheet to about 1 to 2 mm. The crown and the right rear of the hair are inferred, because no view shows them. Hair is a sculpted shell with loose locks, not simulated strands.
- **Houses and trees outside are simpler** than the room, to keep phones fast.
- **Tamil, Hindi, Japanese and emoji** are traced from the device's own fonts, so they look neater and less handwritten than Latin text.
- Very large drawings may exceed the storage limit per entry in the claude.ai copy.

## License

Original project code is available under the [MIT License](LICENSE). Third-party components keep their own licenses: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
