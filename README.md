# Tarkov Companion

Private Escape from Tarkov quest and raid companion for our squad. Windows
desktop app (Tauri), lightweight enough for a weak PC.

Data comes from the [tarkov.dev](https://tarkov.dev) static JSON API (json.tarkov.dev) and their open SVG
maps. Nothing here reads game memory or network traffic.

## What works (v0.1)

- **Header**: PVE/PVP switch (remembered, separate progress per mode), search
  (quests and maps), click-based Bookmarks dropdown, Cart.
- **Maps**: pan/zoom map per location, floor switcher, toggleable layers for
  extracts (PMC/Scav/shared), transits, spawns (PMC/Scav/sniper/boss), quest
  objectives, locked doors and loot containers. Quests on the map can be
  filtered to tracked / available / all. Filters are kept in bookmarks.
- **Quests**: list with status (available / locked / completed) computed from
  your level, faction and finished prerequisites. Detail view shows objectives
  on the map, needed items and keys (add to Cart), prerequisites and unlocks.
- **Progress**: mark quests and individual objectives done, track quests,
  set level and faction, manual "reset progress" and "prestige +1".
- **Offline**: game data is cached locally and refreshed every 6 hours; if the
  API is down the last copy is used. The installer also bundles a data snapshot
  (`scripts/fetch-snapshot.ts`, run by CI) so a fresh install works even while
  tarkov.dev is down.

Not built yet: Raid Planner routing, squad sync, log reader, Loot, Hideout,
Enemies. The code is laid out so they slot in (see "Layout").

## Getting the installer

Every push to `main` (and every pull request) builds a Windows installer on
GitHub Actions: open the run under **Actions → Build Windows installer** and
download `tarkov-companion-setup` from **Artifacts**. You can also start a
build by hand with **Run workflow**.

The installer is unsigned, so Windows SmartScreen will warn ("Windows protected
your PC" → **More info** → **Run anyway**). It installs per user, no admin
needed. It needs Microsoft Edge WebView2, which Windows 10/11 already have; if
it's missing the installer downloads it.

## Developing

Needs Node 22+ and Rust (stable). On Windows also the "Desktop development with
C++" workload from the Visual Studio Build Tools.

```sh
npm install
npm run dev        # UI only, in the browser at http://localhost:1420
npm run app:dev    # full desktop app with hot reload
npm run app:build  # release build + installer
npm run check      # type check
```

## Layout

```
src/
  lib/api/        tarkov.dev client, GraphQL queries, IndexedDB cache, types
  lib/stores/     app state (mode, data, progress), router, bookmarks + cart
  lib/map/        Leaflet map view, game-coordinate CRS, marker builders
  lib/components/ header pieces (search, bookmarks, cart)
  pages/          one file per main section
src-tauri/        native shell (Rust); future home of the log reader
```

`lib/map/markers.ts` turns API data into plain marker specs. The Raid Planner
will reuse those (a route is an ordered list of markers), and squad sync will
add per-player colours to the same quest markers.
