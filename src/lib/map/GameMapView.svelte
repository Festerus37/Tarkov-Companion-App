<script lang="ts" module>
  // Where each keyed map was left (centre, zoom, floor), so coming back to the
  // same view (e.g. Raid Planner after opening a quest) doesn't reset it.
  const savedViews = new Map<string, { center: [number, number]; zoom: number; floor: string }>();
</script>

<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Interactive map: tarkov.dev SVG (or tiles) as the base, our markers on top.
  // Markers are drawn on a canvas (preferCanvas) so hundreds of them stay cheap
  // on a weak PC. Re-create this component (with {#key}) when the map changes.
  import L from 'leaflet';
  import 'leaflet/dist/leaflet.css';
  import { onDestroy, onMount, untrack } from 'svelte';
  import type { GameMap } from '../api/types';
  import { loadSvg, type MapViewConfig } from '../api/tarkovdev';
  import { GLYPHS, SHAPES, shapeFor, type GlyphPart } from './icons';
  import { configBounds, makeCrs, toLatLng, svgBoundsOf } from './crs';
  import { floorBadges, floorOfPos, orderFloors } from './floors';
  import { layerById, type LayerId, type MapLine, type MarkerSpec } from './markers';

  interface Props {
    map: GameMap;
    config: MapViewConfig | undefined;
    markers: MarkerSpec[];
    visible: Set<LayerId>;
    /** Marker ids to zoom to (e.g. a quest's objectives). */
    focus?: string[];
    /** Marker id to emphasise (selected). */
    selected?: string | null;
    onMarkerClick?: (m: MarkerSpec) => void;
    /** Polylines drawn under the markers (Raid Planner route). */
    lines?: MapLine[];
    /** Fade markers that are on a different floor than the one picked (Maps page). */
    fadeOtherFloors?: boolean;
    /** Small preview: no panning, zooming or floor picker (quest page mini-map). */
    compact?: boolean;
    /** Remember pan/zoom/floor under this key and restore it on the next mount. */
    viewKey?: string;
  }

  let { map, config, markers, visible, focus = [], selected = null, onMarkerClick, lines = [], fadeOtherFloors = false, compact = false, viewKey }: Props = $props();
  let lineGroup: L.LayerGroup | null = null;
  let routeRenderer: L.Renderer | null = null;

  let el: HTMLDivElement;
  let lmap: L.Map | null = null;
  let svgEl: SVGSVGElement | null = null;
  let floorTiles: L.TileLayer[] = [];
  let baseTiles: L.TileLayer | null = null;
  const outlineById = new Map<string, L.Polygon>();
  const groups = new Map<LayerId, L.FeatureGroup>();
  const byId = new Map<string, L.Layer>();
  let floor = $state<string>('');
  let baseError = $state<string | null>(null);

  // Top floor first, Ground in its place, basements last (see floors.ts).
  const floors = $derived(config?.layers?.length ? orderFloors(config.layers, config.heightRange, config.groundLabel) : []);

  onMount(() => {
    if (!config) return;
    const bounds = configBounds(config);
    lmap = L.map(el, {
      crs: makeCrs(config),
      preferCanvas: true,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 90,
      attributionControl: false,
      minZoom: (config.minZoom ?? 1) - 1,
      maxZoom: (config.maxZoom ?? 6) + 1,
      maxBounds: bounds?.pad(0.5),
      ...(compact
        ? { zoomControl: false, dragging: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false }
        : {}),
    });
    // Base map image gets its own pane under the markers (Leaflet's CSS would
    // otherwise stack an SVG overlay above the canvas the markers are drawn on).
    lmap.createPane('base').style.zIndex = '250';
    // Route lines sit between the map image and the markers.
    lmap.createPane('route').style.zIndex = '300';
    routeRenderer = L.svg({ pane: 'route' });
    lmap.zoomControl?.setPosition('bottomleft');
    const saved = viewKey ? savedViews.get(viewKey) : undefined;
    if (saved) {
      lmap.setView(saved.center, saved.zoom, { animate: false });
      floor = saved.floor;
    } else if (bounds) lmap.fitBounds(bounds);
    else lmap.setView([0, 0], 2);

    void addBase(bounds);
    addLabels();
    lmap.on('zoomend', scheduleDeclutter);
  });

  onDestroy(() => {
    if (lmap && viewKey) {
      const c = lmap.getCenter();
      savedViews.set(viewKey, { center: [c.lat, c.lng], zoom: lmap.getZoom(), floor });
    }
    lmap?.remove();
    lmap = null;
  });

  async function addBase(bounds: L.LatLngBounds | undefined) {
    if (!config || !lmap) return;
    try {
      if (config.svgPath && bounds) {
        const text = await loadSvg(config.svgPath);
        if (!lmap) return;
        const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
        svgEl = doc.documentElement as unknown as SVGSVGElement;
        svgEl.setAttribute('preserveAspectRatio', 'none');
        L.svgOverlay(svgEl, svgBoundsOf(config) ?? bounds, { interactive: false, className: 'map-base', pane: 'base' }).addTo(lmap);
        applySvgFloor();
      } else if (config.tilePath) {
        baseTiles = L.tileLayer(config.tilePath, {
          tileSize: config.tileSize ?? 256,
          bounds,
          maxNativeZoom: config.maxZoom,
          minNativeZoom: config.minZoom,
          noWrap: true,
        }).addTo(lmap).bringToBack();
        applyTileFloor();
      } else {
        baseError = 'No map image available for this map yet.';
      }
    } catch (e) {
      baseError = e instanceof Error ? e.message : String(e);
    }
  }

  /** SVG maps keep each floor as a <g id="Second_Floor"> group; show only the chosen one. */
  function applySvgFloor() {
    if (!svgEl || !config) return;
    for (const l of config.layers ?? []) {
      if (!l.svgLayer) continue;
      const g = svgEl.querySelector<SVGGElement>(`#${CSS.escape(l.svgLayer)}`);
      if (g) g.style.display = l.name === floor ? '' : 'none';
    }
    const base = config.svgLayer ? svgEl.querySelector<SVGGElement>(`#${CSS.escape(config.svgLayer)}`) : null;
    if (base) base.style.opacity = floor ? '0.35' : '1';
  }

  function applyTileFloor() {
    if (!lmap || !config) return;
    for (const t of floorTiles) t.remove();
    floorTiles = [];
    const layer = config.layers?.find((l) => l.name === floor);
    const paths = layer?.tilePaths ?? (layer?.tilePath ? [layer.tilePath] : []);
    if (paths.length && !config.svgPath) {
      floorTiles = paths.map((p) =>
        L.tileLayer(p, {
          tileSize: config!.tileSize ?? 256,
          bounds: configBounds(config!),
          maxNativeZoom: config!.maxZoom,
          minNativeZoom: config!.minZoom,
          noWrap: true,
        }).addTo(lmap!),
      );
    }
    // Like tarkov.dev: the base level fades behind a picked floor. Icebreaker's
    // decks are complete images, so there the base is hidden entirely.
    baseTiles?.setOpacity(floorTiles.length ? (config.hideBaseOnFloor ? 0 : 0.3) : 1);
  }

  $effect(() => {
    void floor;
    applySvgFloor();
    applyTileFloor();
  });

  function addLabels() {
    if (!lmap || !config?.labels) return;
    for (const lb of config.labels) {
      const icon = L.divIcon({
        className: 'map-label',
        html: `<span style="transform:rotate(${lb.rotation ?? 0}deg)">${escapeHtml(lb.text)}</span>`,
        iconSize: [0, 0],
      });
      L.marker([lb.position[1], lb.position[0]], { icon, interactive: false, keyboard: false }).addTo(lmap);
    }
  }

  // Canvas marker that draws a layer glyph (icons.ts) on a coloured disc.
  const glyphCache = new Map<LayerId, { d: Path2D; h: boolean }[]>();
  function glyphPaths(layer: LayerId) {
    let g = glyphCache.get(layer);
    if (!g) {
      g = (GLYPHS[layer] as GlyphPart[]).map((p) => ({ d: new Path2D(p.d), h: !!p.h }));
      glyphCache.set(layer, g);
    }
    return g;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const GlyphMarker: new (ll: L.LatLngExpression, o: L.CircleMarkerOptions) => L.CircleMarker = (L.CircleMarker as any).extend({
    _updatePath(this: any) {
      const r = this._renderer;
      if (!r?._drawing || this._empty()) return;
      const ctx: CanvasRenderingContext2D = r._ctx;
      const o = this.options;
      const rad: number = this._radius;
      const k = (rad * 2) / 20;
      ctx.save();
      ctx.globalAlpha = o.opacity ?? 1;
      ctx.translate(this._point.x - rad, this._point.y - rad);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.arc(10, 10, 9, 0, Math.PI * 2);
      ctx.fillStyle = o.fillColor;
      ctx.fill();
      ctx.lineWidth = (o.weight ?? 1) * 1.2 / k;
      ctx.strokeStyle = o.color;
      ctx.stroke();
      for (const p of o.glyph as { d: Path2D; h: boolean }[]) {
        ctx.fillStyle = p.h ? o.fillColor : '#111';
        ctx.fill(p.d);
      }
      ctx.restore();
    },
  });

  /** "(PMC)", "(SCAV)" or "(PMC & SCAV)"; co-op names already say so. */
  function extractSuffix(m: MarkerSpec) {
    if (m.layer === 'extract-pmc') return ' (PMC)';
    if (m.layer === 'extract-scav') return ' (SCAV)';
    return /co-?op/i.test(m.title) ? '' : ' (PMC &amp; SCAV)';
  }

  function escapeHtml(s: string) {
    return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  }

  function drawMarkers() {
    if (!lmap) return;
    for (const g of groups.values()) g.remove();
    groups.clear();
    byId.clear();
    outlineById.clear();
    labelled = [];
    for (const m of markers) {
      const def = layerById[m.layer];
      const color = m.color ?? def.color;
      let group = groups.get(m.layer);
      if (!group) {
        group = L.featureGroup();
        groups.set(m.layer, group);
      }
      if (m.outline && m.outline.length > 2) {
        const poly = L.polygon(m.outline.map(toLatLng), {
          color,
          weight: 1.5,
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(group);
        outlineById.set(m.id, poly);
      }
      let layer: L.Layer;
      const shape = shapeFor(m.layer);
      if (m.layer === 'pin') {
        // Arrow in the player's colour, pointing where they looked.
        let angle = 0;
        if (m.ahead) {
          const a = lmap.latLngToLayerPoint(toLatLng(m.pos));
          const b = lmap.latLngToLayerPoint(toLatLng(m.ahead));
          angle = (Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI;
        }
        layer = L.marker(toLatLng(m.pos), {
          zIndexOffset: 2000,
          icon: L.divIcon({
            className: 'pos-pin',
            // Dot in the player's colour (small notch = where they looked), name beside it.
            html: `<svg viewBox="0 0 24 24" style="transform:rotate(${angle}deg)"><path d="M12 2.5 14.6 6.6H9.4Z" fill="${color}" stroke="#111" stroke-width="1" stroke-linejoin="round"/><circle cx="12" cy="12" r="6" fill="${color}" stroke="#111" stroke-width="1.6"/></svg>${m.label ? `<span style="color:${color}">${escapeHtml(m.label)}</span>` : ''}`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          }),
        });
      } else if (m.badge) {
        layer = L.marker(toLatLng(m.pos), {
          icon: L.divIcon({
            className: 'quest-pin',
            html: `<span style="background:${color}">${escapeHtml(m.badge)}</span>${m.dots?.length ? `<em class="sq-dots">${m.dots.map((c) => `<i style="background:${c}"></i>`).join('')}</em>` : ''}`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
        });
      } else if (shape) {
        // Spawns, extracts and transits get symbols instead of dots. Extract
        // names (in their type's colour) and boss names are always shown next
        // to the symbol (placed by declutter()).
        const size = Math.round((m.radius ?? 6) * (shape === 'spawn' ? 2.6 : shape === 'boss' ? 3 : 3.2));
        const text = shape === 'extract' ? m.title : shape === 'boss' ? m.label : undefined;
        const label = text && !compact ? `<span class="ex-name${shape === 'boss' ? ' boss-name' : ''}" style="color:${color}">${escapeHtml(text)}</span>` : '';
        // Floor badge for extracts and transits on another floor (see applyFloorFade).
        const badge = (shape === 'extract' || shape === 'transit') && floors.length ? `<span class="fl-badge" style="border-color:${color}"></span>` : '';
        layer = L.marker(toLatLng(m.pos), {
          icon: L.divIcon({
            className: `shape-pin shape-${shape}`,
            html: `${SHAPES[shape](color)}${label}${badge}`,
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
          }),
          riseOnHover: true,
        });
        if (label) labelled.push({ id: m.id, layer: layer as L.Marker, prio: m.layer === 'extract-pmc' ? 0 : m.layer === 'extract-shared' ? 1 : m.layer === 'spawn-boss' ? 3 : 2 });
      } else if (GLYPHS[m.layer]) {
        // Icon on a disc, still drawn on the canvas (cheap with many markers).
        layer = new GlyphMarker(toLatLng(m.pos), {
          glyph: glyphPaths(m.layer),
          radius: Math.max(6.5, (m.radius ?? 6) + 2.5),
          color: '#111',
          weight: 1,
          fillColor: color,
          fillOpacity: 0.95,
        } as L.CircleMarkerOptions);
      } else {
        layer = L.circleMarker(toLatLng(m.pos), {
          radius: m.radius ?? (m.layer === 'container' ? 4 : 6),
          color: '#111',
          weight: 1,
          fillColor: color,
          fillOpacity: 0.95,
        });
      }
      (layer as L.Marker).bindTooltip(
        shape === 'extract'
          ? `<b>${escapeHtml(m.title)}</b>${extractSuffix(m)}`
          : `<b>${escapeHtml(m.title)}</b>${m.subtitle ? `<br>${escapeHtml(m.subtitle)}` : ''}`,
        { direction: 'top', offset: [0, -8], className: 'map-tip' },
      );
      layer.on('click', () => onMarkerClick?.(m));
      layer.addTo(group);
      byId.set(m.id, layer);
    }
    untrack(applyVisibility);
    untrack(applyFloorFade);
    scheduleDeclutter();
  }

  // ---- extract name labels: try right, left, above, below; hide if no room ----
  let labelled: { id: string; layer: L.Marker; prio: number }[] = [];
  let declutterQueued = false;
  function scheduleDeclutter() {
    if (declutterQueued) return;
    declutterQueued = true;
    requestAnimationFrame(() => {
      declutterQueued = false;
      declutter();
    });
  }
  function declutter() {
    if (!lmap) return;
    const placed: DOMRect[] = [];
    const hit = (r: DOMRect) => placed.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top);
    // Symbols are obstacles too, so a name never covers another extract.
    const entries = labelled
      .filter((e) => lmap!.hasLayer(e.layer))
      .map((e) => ({ ...e, el: e.layer.getElement() }))
      .filter((e): e is typeof e & { el: HTMLElement } => !!e.el);
    for (const e of entries) placed.push(e.el.getBoundingClientRect());
    // The selected marker's name wins over others.
    for (const e of entries.sort((a, b) => (a.id === selected ? -1 : a.prio) - (b.id === selected ? -1 : b.prio))) {
      const lab = e.el.querySelector<HTMLElement>('.ex-name');
      if (!lab) continue;
      let ok = false;
      for (const pos of ['r', 'l', 't', 'b']) {
        lab.dataset.pos = pos;
        const r = lab.getBoundingClientRect();
        if (!hit(r)) {
          placed.push(r);
          ok = true;
          break;
        }
      }
      lab.style.visibility = ok ? '' : 'hidden';
    }
  }

  // ---- fade markers on other floors ----
  const floorById = $derived.by(() => {
    const out = new Map<string, string>();
    const layers = config?.layers ?? [];
    if (!layers.length) return out;
    for (const m of markers) out.set(m.id, m.anyFloor ? '*' : floorOfPos(m.pos, layers));
    return out;
  });

  const badgeText = $derived(floorBadges(floors));
  const keepsOpacity = (id: string) => id.startsWith('ex:') || id.startsWith('tr:');

  function applyFloorFade() {
    for (const [id, layer] of byId) {
      const mf = floorById.get(id) ?? '';
      // Extracts and transits stay fully visible and say which floor they are on.
      if (keepsOpacity(id) && layer instanceof L.Marker) {
        const el = layer.getElement()?.querySelector<HTMLElement>('.fl-badge');
        if (el) {
          el.textContent = badgeText.get(mf) ?? '';
          el.style.display = floors.length && mf !== floor ? '' : 'none';
        }
        layer.setOpacity(1);
        continue;
      }
      const on = !fadeOtherFloors || mf === floor || mf === '*';
      const o = on ? 1 : 0.22;
      if (layer instanceof L.CircleMarker) layer.setStyle({ opacity: o, fillOpacity: on ? 0.95 : 0.2 });
      else if (layer instanceof L.Marker) layer.setOpacity(o);
      outlineById.get(id)?.setStyle({ opacity: o, fillOpacity: on ? 0.12 : 0.03 });
    }
  }

  $effect(() => {
    void floor;
    void floorById;
    applyFloorFade();
  });

  function applyVisibility() {
    if (!lmap) return;
    for (const [id, g] of groups) {
      if (visible.has(id)) g.addTo(lmap);
      else g.remove();
    }
    untrack(applyFloorFade);
    scheduleDeclutter();
  }

  function fitFocus() {
    if (!lmap || focus.length === 0) return;
    const pts = focus
      .map((id) => byId.get(id))
      .filter((l): l is L.Marker => !!l && 'getLatLng' in l)
      .map((l) => l.getLatLng());
    if (pts.length === 0) return;
    lmap.fitBounds(L.latLngBounds(pts).pad(0.4), { maxZoom: (config?.maxZoom ?? 5) - 1 });
  }

  function drawLines() {
    if (!lmap) return;
    lineGroup?.remove();
    lineGroup = L.layerGroup();
    for (const l of lines) {
      if (l.points.length < 2) continue;
      const pts = l.points.map(toLatLng);
      // Dark casing first so the line reads on both light and dark map areas.
      L.polyline(pts, { color: '#000', weight: (l.weight ?? 3) + 3, opacity: 0.55, interactive: false, renderer: routeRenderer ?? undefined }).addTo(lineGroup);
      L.polyline(pts, {
        color: l.color,
        weight: l.weight ?? 3,
        dashArray: l.dashed ? '6 8' : undefined,
        interactive: false,
        renderer: routeRenderer ?? undefined,
      }).addTo(lineGroup);
    }
    lineGroup.addTo(lmap);
  }

  $effect(() => {
    void lines;
    drawLines();
  });
  $effect(() => {
    void markers;
    drawMarkers();
  });
  $effect(() => {
    void visible;
    applyVisibility();
  });
  $effect(() => {
    void focus;
    fitFocus();
  });
  $effect(() => {
    const id = selected;
    for (const [mid, layer] of byId) {
      const on = mid === id;
      if (layer instanceof L.CircleMarker) layer.setStyle({ weight: on ? 3 : 1, color: on ? '#fff' : '#111' });
      else if (layer instanceof L.Marker) layer.getElement()?.classList.toggle('selected', on);
    }
    scheduleDeclutter();
  });
</script>

<div class="map-wrap" class:compact>
  <div class="map" bind:this={el}></div>
  {#if !config}
    <div class="map-msg">{_('No interactive map exists for')} {map.name} {_('yet.')}</div>
  {:else if baseError}
    <div class="map-msg small">{_('Map image failed to load:')} {baseError}</div>
  {/if}
  {#if floors.length > 0 && !compact}
    <div class="floors">
      {#if floors.length > 8}
        <!-- Icebreaker has 17 decks: a list is easier than a wall of buttons. -->
        <select value={floor} onchange={(e) => (floor = e.currentTarget.value)} size={Math.min(floors.length, 18)}>
          {#each floors as f, i (f.name + i)}<option value={f.name}>{f.label}</option>{/each}
        </select>
      {:else}
        {#each floors as f, i (f.name + i)}
          <button class:active={floor === f.name} onclick={() => (floor = f.name)}>{f.label}</button>
        {/each}
      {/if}
    </div>
  {/if}
  {#if config?.author && !compact}
    <div class="credit">
      {_('Map:')} <a href={config.authorLink} target="_blank" rel="noreferrer">{config.author}</a> {_('via tarkov.dev')}
    </div>
  {/if}
</div>

<style>
  .map-wrap {
    position: relative;
    width: 100%;
    height: 100%;
  }
  .map {
    position: absolute;
    inset: 0;
    background: #0c0d0e;
  }
  .map-msg {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: var(--muted);
    pointer-events: none;
  }
  .map-msg.small {
    inset: auto 0 2rem 0;
    font-size: 0.85rem;
  }
  .floors {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 500;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .floors button {
    font-size: 0.78rem;
    padding: 3px 8px;
    text-align: left;
  }
  .floors select {
    font-size: 0.78rem;
    padding: 2px;
    max-width: 180px;
  }
  .floors button.active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .credit {
    position: absolute;
    right: 6px;
    bottom: 4px;
    z-index: 500;
    font-size: 0.7rem;
    color: var(--muted);
  }
  :global(.map-base) {
    pointer-events: none;
  }
  :global(.map-label) {
    pointer-events: none;
  }
  :global(.map-label span) {
    display: inline-block;
    transform-origin: center;
    white-space: nowrap;
    translate: -50% -50%;
    color: #e8e2cf;
    font-size: 12px;
    font-weight: 600;
    text-shadow: 0 0 3px #000, 0 0 3px #000;
  }
  :global(.quest-pin span) {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 1px solid #111;
    color: #111;
    font: 700 10px/1 system-ui, sans-serif;
    box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.4);
  }
  :global(.quest-pin.selected span) {
    outline: 3px solid #fff;
  }
  :global(.shape-pin svg) {
    width: 100%;
    height: 100%;
    display: block;
    filter: drop-shadow(0 0 1.5px rgba(0, 0, 0, 0.8));
  }
  :global(.shape-pin.selected svg) {
    filter: drop-shadow(0 0 3px #fff) drop-shadow(0 0 2px #fff);
  }
  :global(.ex-name) {
    position: absolute;
    white-space: nowrap;
    font: 600 11px/1.2 system-ui, sans-serif;
    color: #f2ecd9;
    background: rgba(12, 13, 14, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.12);
    padding: 1px 5px;
    border-radius: 3px;
    pointer-events: none;
    top: 50%;
    left: calc(100% + 4px);
    translate: 0 -50%;
  }
  :global(.ex-name[data-pos='l']) {
    left: auto;
    right: calc(100% + 4px);
  }
  :global(.ex-name[data-pos='t']) {
    top: auto;
    bottom: calc(100% + 3px);
    left: 50%;
    translate: -50% 0;
  }
  :global(.ex-name[data-pos='b']) {
    top: calc(100% + 3px);
    left: 50%;
    translate: -50% 0;
  }
  :global(.boss-name) {
    font-weight: 700;
  }
  :global(.pos-pin) {
    filter: drop-shadow(0 0 4px rgba(0, 0, 0, 0.8));
  }
  :global(.pos-pin svg) {
    width: 24px;
    height: 24px;
    display: block;
    animation: pin-pop 0.4s ease-out;
  }
  :global(.pos-pin span) {
    position: absolute;
    left: 100%;
    top: 50%;
    transform: translate(2px, -50%);
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    text-shadow: 0 0 3px #000, 0 0 3px #000;
  }
  @keyframes pin-pop {
    from {
      transform: scale(1.8);
      opacity: 0;
    }
  }
  :global(.sq-dots) {
    position: absolute;
    left: 50%;
    top: 100%;
    transform: translate(-50%, 2px);
    display: flex;
    gap: 2px;
    pointer-events: none;
  }
  :global(.sq-dots i) {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    box-shadow: 0 0 0 1px #000;
  }
  :global(.fl-badge) {
    position: absolute;
    right: -7px;
    top: -7px;
    min-width: 14px;
    height: 14px;
    padding: 0 2px;
    box-sizing: border-box;
    border-radius: 7px;
    border: 1.5px solid;
    background: #111;
    color: #fff;
    font: 700 9px/11px system-ui, sans-serif;
    text-align: center;
    pointer-events: none;
  }
  :global(.map-tip) {
    background: #15171a;
    color: #e8e2cf;
    border: 1px solid #3a3a32;
    /* Wide rather than tall: easier to read at a glance. */
    width: max-content;
    max-width: 560px;
    white-space: normal;
  }
  :global(.leaflet-container) {
    font: inherit;
  }
</style>
