<svelte:options namespace="svg" />

<script lang="ts" module>
  // Our own stylised night chart of the Tarkov region, drawn in code (no game
  // or tarkov.market artwork). Coordinates use the same 1357 x 1187 frame as
  // the in-game "Select location" screen so the location dots line up with
  // Tomas's reference layout. The art runs well past that frame on every side,
  // so a wide or tall window shows more coast and city instead of empty bars.

  // Small seeded random so the city blocks look the same on every start.
  function rng(seed: number) {
    return () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  }

  /** Blocks of a district: a loose grid of small rectangles, slightly rotated. */
  function blocks(cx: number, cy: number, w: number, h: number, step: number, angle: number, seed: number, fill = 0.72) {
    const r = rng(seed);
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (let y = -h / 2; y < h / 2; y += step) {
      for (let x = -w / 2; x < w / 2; x += step) {
        // Round-ish districts: thin out towards the edge.
        const d = Math.hypot((x / w) * 2, (y / h) * 2);
        if (r() > fill * (1.15 - d)) continue;
        const bw = step * (0.45 + r() * 0.4);
        const bh = step * (0.45 + r() * 0.4);
        out.push({ x: x + (step - bw) / 2, y: y + (step - bh) / 2, w: bw, h: bh });
      }
    }
    return { cx, cy, angle, out };
  }

  export const DISTRICTS = [
    blocks(990, 330, 520, 420, 22, -18, 11), // city: Streets / Ground Zero / Lab
    blocks(1190, 120, 420, 300, 26, -10, 23, 0.55),
    blocks(1300, 560, 380, 520, 28, -24, 37, 0.5),
    blocks(740, 600, 230, 150, 20, 8, 41, 0.6), // Customs industrial
    blocks(530, 650, 150, 120, 18, -30, 53, 0.65), // Reserve base
    blocks(820, 1010, 420, 260, 24, -12, 61, 0.5), // south suburbs
    blocks(470, 150, 160, 150, 18, 30, 71, 0.6), // north port
    blocks(450, 940, 160, 110, 16, 35, 83, 0.75), // Terminal port
  ];

  // Contour rings for the hills (Woods, Lighthouse ridge, north-west).
  export const HILLS = [
    { cx: 560, cy: 470, rx: 150, ry: 95, n: 5, rot: -25 },
    { cx: 330, cy: 560, rx: 85, ry: 60, n: 4, rot: 30 },
    { cx: 640, cy: 270, rx: 120, ry: 70, n: 4, rot: 10 },
    { cx: 1010, cy: 820, rx: 110, ry: 60, n: 3, rot: -15 },
  ];
</script>

<script lang="ts">
  let { id = 'ra' }: { id?: string } = $props();
</script>

<!-- West coast, south to north; everything east of it is land. -->
<defs>
  <linearGradient id="{id}-land" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#1b2326" />
    <stop offset="1" stop-color="#161c1e" />
  </linearGradient>
  <pattern id="{id}-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
    <line x1="0" y1="0" x2="0" y2="14" stroke="#16242a" stroke-width="1.2" />
  </pattern>
  <pattern id="{id}-grid" width="120" height="120" patternUnits="userSpaceOnUse">
    <path d="M120 0H0V120" fill="none" stroke="#9fb8b0" stroke-opacity="0.06" stroke-width="1.2" />
  </pattern>
  <filter id="{id}-grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
    <feColorMatrix values="0 0 0 0 0.6  0 0 0 0 0.65  0 0 0 0 0.6  0 0 0 0.05 0" />
  </filter>
</defs>

<!-- sea -->
<rect x="-1400" y="-900" width="4200" height="3000" fill="#0b1215" />
<rect x="-1400" y="-900" width="4200" height="3000" fill="url(#{id}-hatch)" opacity="0.6" />

<!-- land -->
<path
  d="M2700 -900 V2100 H640 C600 1500 560 1250 520 1120 L470 1060 430 1010 372 985 360 950 392 912 358 868 330 820 300 775 268 720 240 668 218 618 222 572 246 532 278 500 318 470 352 440 372 405 380 360 398 322 428 290 446 262 432 236 410 222 418 196 448 182 470 160 492 128 520 96 536 50 548 0 560 -60 590 -300 700 -900Z"
  fill="url(#{id}-land)"
  stroke="#3b4a48"
  stroke-width="2.2"
/>
<!-- second coastline line, like a printed chart -->
<path
  d="M520 1120 L470 1060 430 1010 372 985 360 950 392 912 358 868 330 820 300 775 268 720 240 668 218 618 222 572 246 532 278 500 318 470 352 440 372 405 380 360 398 322 428 290 446 262 432 236 410 222 418 196 448 182 470 160 492 128 520 96 536 50 548 0 560 -60"
  fill="none"
  stroke="#2a3a3c"
  stroke-width="1"
  transform="translate(-9 3)"
  stroke-dasharray="2 5"
/>
<!-- piers: north port and Terminal -->
{#each [[404, 205, -60], [398, 228, -60], [392, 251, -62], [350, 900, 215], [338, 925, 215], [366, 958, 210], [384, 982, 205]] as [x, y, a]}
  <rect x={x - 46} y={y - 4} width="46" height="8" fill="#1b2326" stroke="#3b4a48" stroke-width="1.4" transform="rotate({a} {x} {y})" />
{/each}
<!-- islands: Lighthouse rock, outer skerries -->
<path d="M168 548c14-14 40-12 46 4s-8 30-26 30-30-18-20-34Z" fill="#1b2326" stroke="#3b4a48" stroke-width="2" />
<path d="M120 470c8-6 20-4 22 4s-6 12-14 11-14-9-8-15Z M96 640c6-5 16-3 17 3s-5 10-11 9-10-7-6-12Z" fill="#1b2326" stroke="#3b4a48" stroke-width="1.6" />

<!-- grain over everything drawn so far -->
<rect x="-1400" y="-900" width="4200" height="3000" filter="url(#{id}-grain)" />

<!-- hills -->
{#each HILLS as h}
  {#each Array(h.n) as _, i}
    <ellipse
      cx={h.cx}
      cy={h.cy}
      rx={h.rx * (1 - i / (h.n + 0.6))}
      ry={h.ry * (1 - i / (h.n + 0.6))}
      transform="rotate({h.rot} {h.cx} {h.cy})"
      fill="none"
      stroke="#2c3a36"
      stroke-width={i === 0 ? 1.4 : 1}
    />
  {/each}
{/each}

<!-- lake in the woods and the river through the city -->
<path d="M600 400c22-10 48 4 46 30s-14 56-36 62-44-12-42-40 10-44 32-52Z" fill="#0d171b" stroke="#2f4448" stroke-width="1.6" />
<path
  d="M790 -300 C800 0 770 160 800 260 S830 420 812 520 870 660 900 760 1010 920 1120 1010 1300 1150 1500 1250"
  fill="none"
  stroke="#0f1b20"
  stroke-width="16"
  stroke-linecap="round"
/>
<path
  d="M790 -300 C800 0 770 160 800 260 S830 420 812 520 870 660 900 760 1010 920 1120 1010 1300 1150 1500 1250"
  fill="none"
  stroke="#2b4046"
  stroke-width="1.2"
/>

<!-- districts -->
{#each DISTRICTS as d}
  <g transform="translate({d.cx} {d.cy}) rotate({d.angle})">
    {#each d.out as b}
      <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="#222b2d" stroke="#2f3a3b" stroke-width="0.8" />
    {/each}
  </g>
{/each}

<!-- Interchange ring road -->
<g fill="none" stroke="#3a4644" stroke-width="3">
  <ellipse cx="850" cy="690" rx="48" ry="30" transform="rotate(-20 850 690)" />
  <path d="M770 735 Q850 690 940 645" />
</g>

<!-- roads -->
<g fill="none" stroke="#39443f" stroke-linecap="round" stroke-linejoin="round">
  <path stroke-width="3.4" d="M520 1110 C600 980 700 860 820 760 S1000 560 1060 420 1160 160 1240 -200" />
  <path stroke-width="2.6" d="M270 590 C360 620 430 640 520 630 S700 600 760 580 900 560 1000 600 1300 700 1600 760" />
  <path stroke-width="2.2" d="M375 745 C430 700 500 680 560 640" />
  <path stroke-width="2.2" d="M630 366 C640 430 640 480 640 523 S700 560 722 576" />
  <path stroke-width="1.6" d="M630 366 C560 330 480 300 440 270" />
  <path stroke-width="1.6" d="M848 408 C900 360 930 320 943 287" />
  <path stroke-width="1.6" d="M640 523 C560 560 540 600 521 629" />
  <path stroke-width="1.6" d="M960 980 C1100 900 1300 880 1700 900" />
</g>
<!-- railway: dashed track -->
<g fill="none" stroke-linecap="butt">
  <path d="M400 320 C480 420 520 520 600 560 S760 540 860 520 1100 470 1400 380" stroke="#4a524c" stroke-width="3" />
  <path d="M400 320 C480 420 520 520 600 560 S760 540 860 520 1100 470 1400 380" stroke="#161c1e" stroke-width="1.6" stroke-dasharray="7 7" />
  <path d="M600 560 C640 700 600 850 470 960" stroke="#4a524c" stroke-width="2.4" />
  <path d="M600 560 C640 700 600 850 470 960" stroke="#161c1e" stroke-width="1.2" stroke-dasharray="6 6" />
</g>

<!-- map furniture: grid, compass, scale -->
<rect x="-1400" y="-900" width="4200" height="3000" fill="url(#{id}-grid)" />
<g transform="translate(150 1060)" fill="none" stroke="#6f7f78" stroke-opacity="0.55">
  <circle r="34" stroke-width="1.2" />
  <circle r="26" stroke-width="0.8" stroke-dasharray="2 3" />
  <path d="M0 -44 L7 0 0 44 -7 0Z" fill="#6f7f78" fill-opacity="0.25" stroke-width="1" />
  <text y="-50" text-anchor="middle" fill="#8b9a92" stroke="none" font-size="16" font-weight="700">N</text>
</g>
<g transform="translate(110 1140)" stroke="#6f7f78" stroke-opacity="0.6" fill="none">
  <path d="M0 0H160M0 -6V6M80 -4V4M160 -6V6" stroke-width="1.4" />
  <text x="80" y="22" text-anchor="middle" fill="#7d8b84" stroke="none" font-size="13" letter-spacing="2">1 KM</text>
</g>
