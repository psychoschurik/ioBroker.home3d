# CLAUDE.md — ioBroker.home3d

3D floor plan editor and live visualization for ioBroker. **Web-only adapter** (`common.onlyWWW: true`): there is no
backend process. The web adapter serves `www/` under `/home3d/`, and the page talks to ioBroker over the socket of web
with `@iobroker/socket-client` (like vis-2). Login and ACL are those of web.

Setup on a new machine, the test system vitanova (boat) and what is configured there: see `HANDOVER.md`.

## Layout

| Path | Content |
| --- | --- |
| `frontend/` | Own browser code (TypeScript, React), built by Vite (`vite.config.ts`) into `www/` |
| `frontend/index.html`, `frontend/public/` | The page; static files (`help.html`, `style.css`, `assets/`, `licenses/`, `vendor/lang`, `vendor/fonts`) copied to `www/` |
| `frontend/bridge.ts` | Entry: connection, live states, provides the `hass`-like object the 3D frontend expects |
| `frontend/shell.ts` | One bar: the page's bar (logo, status, Projekte, Geräte verbinden, Kiosk, Hilfe) moves into the slots "start"/"end" of the 3D view's header (`oneBar` in tasks.ts), not in the kiosk or the card view; Projekte and Geräte verbinden (slot "edit") only in the editor, the status there too unless it reports a problem (`placeStatus`); on a phone (≤ 700 px) two rows: the logo with ⚙ beside it, below the plan and 3D/Editor, no version |
| `frontend/iobroker.ts` | `IoBroker`: socket-client wrapper, implements `IoAccess` (objects/states) and `FileAccess` (files of `home3d.0`) |
| `frontend/store.ts` | `Store`: plans, history, images, mappings; handles every `callWS` message of the 3D frontend |
| `frontend/entities.ts` | Mapping ioBroker datapoints ↔ devices of the 3D frontend, validation, actions (`execute`) |
| `frontend/health.ts` | Battery, low battery, reachability and adapter state of the mapped devices: found once per device below its datapoint (the type-detector first, then by name and role; a folder of devices such as `shelly.0.ble` puts the device one level deeper), subscribed, given to the entities as attributes; a battery device counts as unreachable only after 48 h without a message (it sleeps), or, with `health_stale_min`, after that many minutes without an update of any of its datapoints; `deviceIdOf`: the ioBroker device of a datapoint (nearest `device` object, else the outermost `channel`), given to the 3D view as `iobroker_device` in the entity registry (not `device_id`, which would change grouping and room sensors) |
| `frontend/history.ts`, `sun.ts`, `more-info.ts`, `mdi-icon.ts` | `history/history_during_period`, `home3d/timetravel/history` and `recorder/statistics_during_period` (energy) from the history adapters (beside `Store.call()`); `sun.sun` from the system position; detail dialog with history curve; `<ha-icon>` drawn with `@mdi/js` (full set loaded on demand) |
| `frontend/device-dialog.ts`, `object-tree.ts`, `entity-picker.ts` | "Geräte verbinden" dialog with object tree |
| `frontend/media.ts` | Media players for "Geräte verbinden": a device whose states have media roles (media.state, button.play/pause/next/prev, level.volume, media.title/cover …, as the type-detector names them) becomes one `media_player` mapping with all its actions, shown as the entry `media_player` below its device; its app (`media.app`) and input (`media.input`) become `app_name`, `source`, `source_list` and `select_source` (the chips YouTube, Netflix, HDMI 1 … in the quick menu, patch `mediaMenu` opens it on a long press) |
| `frontend/device-kinds.ts`, `device-add.ts`, `state-texts.ts` | Devices made of parts, set by hand in the editor ("Gerätetyp", "Datenpunkte des Geräts"; the form `fp3dKindForm` of patch `deviceDatapoint`, at a placed device and at the furniture that drives it, e.g. a lamp): `KINDS` (light, switch, cover, climate, fan, lock, media_player, sensor, binary_sensor) with their parts (a light: switch, brightness, rgb, red/green/blue, hue/saturation, color_temp), `guessParts` by role and name beside the datapoint, `buildDevice` makes the mapping from the parts, `rebuilt` keeps what was set by hand; `findLights`/`lightCandidates`: switch, dimmer, colour and white tone of one device become one light in "Geräte verbinden"; `devicesOf` (device-add.ts) for datapoints added in the editor; `stateTexts` the texts of `common.states` |
| `frontend/show.ts` | Steered from ioBroker: `home3d.0.show` (a place or device in words, written by a voice assistant, pi-agent or a script) makes every open 3D view fly there (`fp3dShow`, the matching of the spoken "Zeig …"; patch `showFromIoBroker` in tasks.ts) and confirms with ack and the name shown; `home3d.0.places` (JSON: floors, rooms, named devices) is written by a browser that may write; such a browser also creates both states when missing (an update does not create new `instanceObjects`, and there is no process). Their `common.desc` in `io-package.json` is what an agent reads (pi-agent `adapter_help`) |
| `frontend/assistant.ts` | Voice control through the adapter Assistant: the bridge answers `assist_pipeline/pipeline/list` (the instances of `assistant` switched on), `assist_pipeline/run` (the microphone's PCM over `connection.socket.send` until `SpeechEnd` hears the pause → `sendTo stt` as WAV; a run from `tts` → `sendTo tts`, played as a blob URL) and `conversation/process` / `home3d/voice/converse` (`sendTo ask`, with the room of a tablet in its words) |
| `frontend/datapoint.ts` | Datapoints chosen at the device in the editor (events `iobroker-datapoint`, `iobroker-add-devices` from the patched editor): object browser, change or add mappings; `iobroker-part` (choose or remove one part) and `iobroker-kind` (another device type: a new entity id, swapped in the plan by the editor's `fp3dRekind`), the form is patch `deviceDatapoint` in tasks.ts |
| `frontend/project.ts` | Floor plan files (one plan + its images + the mappings it uses, "Grundriss-Dateien"): format, reading, naming |
| `frontend/projects.ts` | Projects like those of vis-2 (`Projects`): each in its folder `home3d.0/<id>/` with its own `data.json`, images, models, history, the default one in `default/`; the page opens one by `?project=<id>` (`projectFromUrl`, a new page load to switch), `inFolder` gives the store its folder; list, create, copy (the files), rename, delete (`deleteFolder`), export/import as a backup file (`home3d-backup` with `name` and `settings`); `adoptRoot`: the files of the time before project folders (root `data.json`, `images/` …, plan exports in `projects/*.json`) move to `default/` and `exports/` once (only the development's systems had them). `vendor-ext/project-key.ts`: the 3D view's draft and last plan in localStorage per project, the editor's "Kiosk ↗" keeps the project (patch `projectKeys`) |
| `frontend/react/` | React dialogs with MUI and `@iobroker/gui-components` ("Projekte" with the tabs projects (`ProjectList.tsx`) and floor plan files, object browser `DialogSelectID`, file picker `DialogSelectFile`); loaded on demand into `www/chunks/` |
| `frontend/vendor-ext/` | Own code added to the 3D frontend at build time: `post.ts` (screen-space looks: comic outlines, gouache, the warm diorama "cozy"), `hygge.ts` (the style Hygge: wall faces marked in build.ts, vertical boards and skirting in the style shader), `undo.ts` (editor undo history kept across the switch to 3D), `sensor-look.ts` (sensor symbols and texts, also in the editor's floor plan), `mdi-paths.ts` (the symbols drawn at once, without the whole @mdi/js set), `solar-text.ts` (the power written on the solar modules), `steep-frames.ts` (frames on flat ground and flat roofs up to 90° instead of 45°: back posts behind an upright module, details on its glass along its own normal, a 30 cm strip in the plan, grabbed on its modules in the 3D pane; patch `steepFrames`), `sea.ts` (the sea with waves around a boat), `anchor.ts` (a boat's anchor with its chain as a catenary), `boat-gear.ts` + `boat-kinds.ts` (tanks, a gas bottle with valve and collar (the tank holding gas, its own library entry by patch `gasBottle`), rudder, propeller, navigation lights, deck hatches), `porthole.ts` (rounded outlines and plates of the window style "porthole"), `editor-keep.ts` (the editor's view kept across the 3D view), `app-logo.ts` (a TV app's logo when it shows no picture), `media-mute.ts` (the speaker beside a media player's volume: its own mute, else the volume to 0 and back), `weather-data.ts` (wind, fog, pressure trend), `sky-shade.ts` (cloud shadows and wet surfaces in every themed material and the sea), `wind-vane.ts` (windex, windsock, flag; the windsock and the flag also as library entries of their own, patch `vaneEntries`), `flags.ts` (the flags it can fly: countries and the EU drawn by rule, named by `Intl.DisplayNames`), `wall-picture.ts` (the wall picture and the digital photo frame as the pack `home3d` built into the page, served by `packs/list` of the store; a screen's picture rule may have no entity ("Immer"), and its image may be an album of the adapter screensaver, `album:screensaver.0/<album>`, a slide show asked through the bridge (`frontend/albums.ts`: `sendTo` `getAlbums`/`list`/`picture`, a new picture every 15 s by the clock), or come from a datapoint, `state:<entity>` (a URL, a file path of ioBroker or base64, chosen with the event `iobroker-pick-entity` of `datapoint.ts`); patch `wallPicture`), `home-data.ts` (pure: health, mould, price, warnings, mower lanes, water flow), `home-view.ts` (the home looks and their alerts from plan and states, the "Technik" report), `home-fx.ts` (draws them: air, water, sprinklers, mower, sound rings, flood, price glow, cars; the mower and its dock are `mower-model.ts`, also drawn as the library's picture by `boat-picture.ts` with the sprinkler, wind indicator and parking spot), `cars.ts` (saloon, hatchback, van; `chargePort`: the port above a wheel), `car-charge.ts` (a parked car on the cable of the nearest wallbox on its floor within 5 m (`carCharges`, every car and wallbox once): shown while the wallbox says a car is plugged in (`wallboxPhase` of device-cards.ts from its status and power), the port ring in the card colours, pulsing with lights along the cable and ⚡ over the roof while it charges), `house-items.ts` (spiral stair with its round opening, wood stove, chimney, sauna, railing, outdoor steps, light well cutting its hole into the area around it; patch `houseItems` in tasks.ts, which also offers the boat's tank as oil tank), `corner-tub.ts` (the corner bathtub `bathtub_corner`: cut front, rounded basin left open in the rim (`prism` with `holes`), tap on the corner deck, its plan symbol and where its water runs in; patch `houseItems`), `area-heights.ts` (heights at the corners of an area outside, the surface between them; the earth at the house reaches up to such an area; patch `areaHeights`), `outline-gaps.ts` (a floor's outline closes over an outer wall open in part; patch `outlineGaps`), `room-level.ts` (a room's floor raised within its floor, split level: floor, step, furniture, openings, light, walk; patch `roomLevels`; the outdoor type "wall" is patch `gardenWalls`), `roof-cut.ts` (a balcony cut into the roof, Dacheinschnitt: the slope opens over it, cheeks and parapet stand up to the roof, no railing where they are high enough; patch `roofCuts`), `gable-glass.ts` (a window or door glazed up under the roof: a transom, fixed glass up to the slope; patch `gableGlass`), `rail-spans.ts` (where a balcony needs its railing: not where an area outside meets the deck at its level; patch `balconyRails`), `air-vent.ts` (a ventilation's vents: the air streaming out or drawn in by the fan's stage), `own-models.ts` + `own-model-form.ts` + `model-files.ts` (own 3D objects, furniture type `model3d`: GLB/glTF with its colours and textures, OBJ/STL in one colour, read with three's loaders, refused with the reason (Draco, KTX2, external files, size, triangles), normalized to metres and the floor, shaded once; the editor's fields, the viewer draws them and taps them; the loader lives in the viewer's bundle, view3d gives it the reader `home3d/model/get`; patch `ownModels`), `pool-module.ts` (the pool's module, built in instead of a pack: its datapoints, the water, the flow in the pipes, warnings; registered in `modules.ts` by `poolMore`), `device-link.ts` (the device of an entity, `iobroker_device` beside `device_id`: a camera's detection sensors on its device, a car's datapoints, the doorbell's camera; patch `cameraCockpit`, which also reads `?director` / `?director=0` to switch the live director on or off in this browser), `car-card.ts` (the car card on `car_sedan`/`car_hatchback`/`car_van` while the car is home, besides the parking spot; patch `carCards`), `phone-view.ts` + `whats-up.ts` (the phone view, `fp3d-phone` below the 3D view: on a screen up to 600 px or with `?phone` (`?phone=0`: never) a bar at the bottom with 3D, Räume (the room bar's cards, attribute `grid`), "Was ist los?" and the house check; `whatsUp` (pure) lists warnings, open windows/doors/gates (contacts of the plan's openings, window/door contacts, gate covers), unlocked locks, lights (per room) and players on, the health report's problems, each with its one-tap fix; the house check goes through the open/unlocked/on ones and flies to each (`fp3dUpInput`/`fp3dShowEntity` of view3d); on larger screens only the check, from the chip "Hauscheck"; the room bar is released (menu "Anzeige"); patch `phoneView`), `finish.ts` + `finish-form.ts` (colour and material per piece of furniture, its field `finish` {color, wood, light, metal}: "#rrggbb"; the furniture colour table `C` of viewer/furniture.ts is wrapped so its roles (body/fabric/cushion → color, wood, white → light, metal) answer in the finish while the item is drawn in a homely style, packs and moving parts (fridge doors, awning, curtains) included; the editor shows only the groups the item reads, asked once per type from the 3D bundle (`furnitureFinishGroups`, not for lamps); patch `furnitureFinish`), `furniture-motion.ts` + `motion-form.ts` (furniture moving with a datapoint, field `motion` with `motion_invert` and `motion_part`: the standing desk's top (62–127 cm), the TV lift out of the TV board, the bed's head section (up to 60°), the doors of wardrobe, tall cabinet and sideboard (all or one), the drawer of a dresser or nightstand; the plain fridge's two doors on its household door sensors (`door_left` the fridge above, `door_right` the freezer below, kept in the smart fridge's door state; `fridgeMoves`, `fridgeBody`, `fridgeDoors`); `motionState` makes the share 0..1 from %, °, cm/mm/m, on/open, a cover's position; drawn like the awnings: the still part in the floor, the moving part in `fridgeMesh` by `fp3dPushMotion`, a tap on it opens the device; a desk or lift moves the screen glow with it (`screenShift`); patch `furnitureMotion`), `card-peek.ts` (how the glass cards show, menu "Anzeige": always, on hover with only their dot left, off; `cardModes` in tasks.ts), `device-cards.ts` (the module `home3d.devices`, built in beside the pool's: glass cards with controls for robot vacuums, robot mowers, coffee machines, wallboxes, radiators and air conditioners, fridges and freezers; their datapoints in `device_links` of the furniture, a robot vacuum's per-room buttons in `device_rooms`; with `boat-cards.ts`: the cards of a boat's anchor and tanks and of a home battery with shore power from the datapoints of that furniture, and the wind's card over a wind indicator from the wind sensors of the settings) |
| `frontend/lang.ts`, `lang/<code>.ts`, `lang-load.ts` | Texts of the frame (header, dialogs, status and error messages) in the 11 languages of ioBroker: de/en/ru in `lang.ts`, pt, nl, fr, it, es, pl, uk, zh-cn in `lang/<code>.ts` (`satisfies Texts`: every key), loaded as a chunk by `loadTexts` (bridge.ts) and kept on `globalThis` for the copy of lang.ts in the editor's bundle, English until then; `t(key, vars)`, `translatePage()` for `data-i18n*` in `index.html`; the language from the system (`setLanguage`), kept in `<html lang>` and localStorage `home3d-lang` (the help opens `help-ru.html` for Russian, `help-en.html` for all but German) |
| `frontend/model.ts` | Types |
| `src-www/src/` | Upstream 3D frontend (MIT), unchanged except names; patched at build time in `tasks.ts` |
| `www/` | Served by web; completely generated and gitignored: `index.html`, `bridge.js`, `chunks/`, `vendor/home3d*.js`, the public files, `licenses/page-licenses.md` |
| `tasks.ts` | Build with the Vite API: `--app` (frontend/ via `vite.config.ts`), `--vendor` (3D frontend, 8 separate bundles, patches as a `load` plugin) |
| `scripts/demo.ts`, `scripts/dev.ts`, `scripts/demo-data.ts`, `scripts/demo-socket.ts` | Local demo (built `www/`) and Vite dev server, both with a simulated socket; not part of the package |
| `test/*.test.ts` | Unit tests (`node:test`, `node:assert`) against an in-memory file storage |
| `test/packageFiles.js` | `@iobroker/testing` package checks |

## Storage (files of `home3d.0`, meta object from `instanceObjects`; states `show` and `places` from there too)

Every project has the files below in its folder `<id>/` (`id`: `[a-z0-9][a-z0-9_-]{0,39}`, not `exports`); the page
without `?project=` opens `default/`. Exported files (plans, projects) go to `exports/`. `home3d.0.places` holds the
default project's names at the top and the others' below `projects.<id>`; `show` is tried by every open view.

- `data.json`: `{ version: 2, name?, plans, images: {id → file}, mappings, models?: {id → {file, name, ext, bytes, tris, size}}, locate_plan, position_id?, timetravel_instance?, health_stale_min? }` — written on every change;
  `position_id`: a datapoint with the position (GPS on a boat) for `sun.sun` instead of the system settings;
  `timetravel_instance`: the history instance (e.g. `recorder.0`) preferred for the datapoints it records
  (`getEnabledDPs`), missing: the first enabled recorder instance; else per datapoint the instance of its
  `common.custom`, else the default history (time travel, detail dialog, energy). From a recorder the time travel reads
  all its datapoints with one `getSnapshot` and paged `getEvents` (`recorderRows`), high-frequency ones by `getHistory`;
  `health_stale_min`: a device is "unreachable" after that many minutes without an update instead of as it reports
- `history/<plan>.json`: snapshots (max 30)
- `images/<id>.<ext>`: binary images
- `models/<id>.<ext>`: own 3D models (`glb`, `gltf`, `obj`, `stl`, max 20 MB), referenced by `furniture.model`;
  a project carries the ones it uses, a backup all; `home3d/model/prune` removes those no plan (trash included) uses
- IDs that are not `[A-Za-z0-9_-]{1,80}` become `x<hex>` file names (`fileKey`)
- Migration: if `default/data.json` is missing, the state `3d-home.0.storage` of 0.4.0 is imported once

## Rules

- Never load all states. Subscribe only `mappedIds(mappings)`; the object tree loads objects only when the dialog opens.
  Exception, bounded: the health datapoints of the mapped devices (`health.ts`: the state objects below each mapped
  device or channel are read once, at most 400; their battery/unreach/reachable states and the adapter's
  `info.connection`/`alive` are subscribed too). And the instance's own `home3d.0.show` (`show.ts`).
- Never reach external hosts from the page (only exception: a picture whose URL a mapped datapoint gives, e.g. the
  `entity_picture` of a media player such as a YouTube thumbnail); links of the upstream frontend are rewritten to `help.html` in `tasks.ts`.
- A mapping may have a condition `when: { id, values, else }`: its state counts only while datapoint `id` has one of
  `values`, else the device shows `else` (default "off"); `id` is subscribed like the state.
- A mapping may have `reach` (`report`, `never` or minutes) and `reach_connected` (checked only while its adapter is
  connected): when its device counts as unreachable in "Technik"; set at one datapoint, it counts for the whole
  device (`withHealth` in `bridge.ts`); missing: `health_stale_min` of the house.
- A mapping may have `battery`: the datapoint of its device's battery (number: %, boolean: low) or `none`; it wins
  over the type-detector and the guess (`findHealth`) and counts for the whole device.
- A mapping may have `parts` (`device-kinds.ts`): the datapoints of its device by part (`switch`, `brightness`, `rgb`,
  `app` …), set in the editor; state, attributes and actions are rebuilt from them (`buildDevice`). An attribute may
  read several datapoints (an array: R/G/B, hue/saturation), an action rule may write one `index` of an array value;
  `convert` also knows `mired` and `on_off`. The 3D view gets `iobroker_parts` to show them.
- Writes to datapoints only through `execute()` (type, min/max and `write` are checked before the first write);
  `set_value` needs no rule of its own: it writes the mapping's own datapoint (`iobroker_write` marks the writable ones;
  `iobroker_min`/`iobroker_max`/`iobroker_states` give their range and the texts of their values).
- `Store.call()` serializes all requests, reloads `data.json` before changes (stale check against other browsers)
  and rolls back memory if a write fails. Events are sent only after success.
- Read-only: if the user may not write `data.json` (`IoBroker.canWrite`: `readDir` of `home3d.0`, the server evaluates
  `acl.write`) or the URL has `?readonly`, the page runs as in the kiosk, `hass.user.is_admin` is false (no editor) and
  `Store.readOnly` refuses every change in `MUTATING` and writes nothing, not even on the first start.
- `crypto.randomUUID`/`crypto.subtle` are not available on plain http; use `uuid()` / the FNV hash in `entities.ts`.
- All page links are relative (web serves the page under `/home3d/`, possibly behind a proxy).
- Voice: the 3D view speaks the voice protocol of its upstream platform; `frontend/assistant.ts` turns it into `sendTo`
  to an instance of the adapter Assistant (`stt`, `tts`, `ask` with `source: 'home3d'`), never its `voice` command
  (that registers satellites). Texts that named the former voice service are patched in `assistantVoice` (tasks.ts).
- Pro add-ons: only those whose backend this page brings are unlocked (`SERVED` in `tasks.ts`: weather, time travel, energy, household, pool, sound (now-playing cards, sound rings), screens (cover and app colour on TVs), camera cockpit (camera wall, motion trail, detection pins, live director; stills and MJPEG, no live stream), car (the card over our own cars) — shown as "Energie" and "Haushalt", without "Pro"; the pool's module is built in, `frontend/vendor-ext/pool-module.ts`);
  buttons of the others are removed (`proButtons`). The fun extras are unlocked too (`FUN_EXTRAS`).
- Everything is free: no shop, customer account, licence, supporter pass, newsletter or "Pro" in the UI. `noShop` in
  `tasks.ts` removes their pages, teasers and locks and empties their texts (`SHOP_TEXTS`, also taken out of
  `frontend/public/vendor/lang/*.json`); new upstream texts of that kind get the same treatment.
- Locating ("Ortung", Bluetooth presence) is hidden (`noLocate` in `tasks.ts`): it needs a server that reads the
  receivers' signal strengths and learns the rooms, which ioBroker does not have.
- Do not mention the former upstream project name anywhere; keep Mastershort's MIT copyright in NOTICE (shipped with the package) and src-www/LICENSE; README.md and LICENSE carry only copyright lines with a real e-mail address (the repochecker refuses lines without one and GitHub noreply addresses, E4050–E4052).
- Texts of the frame only through `t()` of `frontend/lang.ts` (every key in all 11 languages: de, en, ru there, the others in
  `frontend/lang/<code>.ts`); texts of the 3D view as
  keys of its i18n (de/en patched in `tasks.ts`, other languages in `frontend/public/vendor/lang/<code>.json`, Russian included).
- Own 3D styles: `looks()` in `tasks.ts` patches `looks.ts`, `theme.ts`, `fold.ts`, `viewer3d.ts`, `panel.ts` and `i18n.ts`;
  code that is new goes to `frontend/vendor-ext/` and is imported by the patch, not into `src-www/`.
- React/MUI only in `frontend/react/`, imported with `import()`: the 3D view starts without React. A native modal
  `<dialog>` is always above React dialogs: close it while one is open (see the object browser in `device-dialog.ts`).

## Commands

```bash
npm run build     # tsx tasks.ts (empties www/, then page + 3D frontend)
npm run dev       # Vite dev server with hot reload and simulated devices: http://127.0.0.1:8099/index.html
npm run check     # tsc for frontend/ and for tasks/scripts/tests
npm run lint      # eslint -c eslint.config.mjs (only `--fix` for formatting, no separate prettier)
npm test          # unit tests + package files
npm run demo      # http://127.0.0.1:8099/home3d/index.html
```

## Release

`common.nogit: true` — generated bundles are gitignored, the CI builds (`build: true`). Release with
`npm run release-minor` (release-script, plugins iobroker + license); add changelog lines under
`### **WORK IN PROGRESS**` in README.md. Do not edit `common.news` by hand.

## Name

Until 0.4.0 the adapter was called `3d-home` (invalid: adapter names must start with a letter). Only the migration
(`LEGACY_STATE` in `frontend/iobroker.ts`) and the device discovery still know the old name.
