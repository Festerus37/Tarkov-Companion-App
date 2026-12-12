<!--
  Home "Loot" tile: our own cartoon of an overloaded BEAR, drawn in code in
  the spirit of the picture Tomas liked (no copy of it). A worried bear in a
  grumpy helmet, backpack stuffed with loot.
-->
<script lang="ts">
  const SPARKLES = [[232, 30, 7], [330, 46, 9], [92, 40, 5], [352, 120, 5]];
</script>

<svg viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" class="bear" aria-hidden="true">
  <defs>
    <radialGradient id="lb-bg" cx="45%" cy="40%" r="75%">
      <stop offset="0" stop-color="#2a3650" />
      <stop offset="1" stop-color="#161d2b" />
    </radialGradient>
  </defs>
  <rect width="400" height="225" fill="url(#lb-bg)" />
  <!-- sparkles -->
  <g fill="#f2c94c">
    {#each SPARKLES as [x, y, r], i (i)}
      <path d="M{x} {y - r}Q{x + r * 0.2} {y - r * 0.2} {x + r} {y}Q{x + r * 0.2} {y + r * 0.2} {x} {y + r}Q{x - r * 0.2} {y + r * 0.2} {x - r} {y}Q{x - r * 0.2} {y - r * 0.2} {x} {y - r}Z" />
    {/each}
  </g>

  <g stroke="#1a1612" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">
    <!-- loot sticking out of the pack -->
    <rect x="207" y="58" width="34" height="22" rx="3" fill="#6fae5a" transform="rotate(-14 224 69)" />
    <rect x="236" y="40" width="26" height="44" rx="5" fill="#cfd3d6" />
    <rect x="236" y="54" width="26" height="12" fill="#c0463d" />
    <rect x="262" y="36" width="30" height="20" rx="3" fill="#86b3e6" transform="rotate(18 277 46)" />
    <path d="M268 50h14l3 10v26h-20V60Z" fill="#e0a64a" />
    <rect x="270" y="44" width="10" height="7" fill="#7a5a2a" />
    <circle cx="303" cy="44" r="9" fill="#9cc7e8" />
    <path d="M298 52 290 80M293 66l-6-2M291 73l-6-2" fill="none" stroke-width="3" />
    <!-- backpack -->
    <path d="M206 82h92c8 0 13 6 13 13v86c0 9-6 15-15 15h-88c-8 0-12-6-12-13V95c0-7 4-13 10-13Z" fill="#8c7b48" />
    <path d="M204 84c18-8 70-10 104 0l-4 26c-30-7-64-7-96 0Z" fill="#a08e56" />
    <rect x="252" y="140" width="46" height="42" rx="6" fill="#7a6a3c" />
    <path d="M256 150h38M256 160h38M256 170h38" stroke="#5e5130" stroke-width="2" />
    <rect x="258" y="122" width="22" height="14" rx="2" fill="#86b3e6" transform="rotate(-8 269 129)" />
    <!-- bandage patch -->
    <g transform="rotate(-25 232 128)">
      <rect x="216" y="122" width="34" height="12" rx="5" fill="#e8b48a" />
    </g>
    <g transform="rotate(30 232 128)">
      <rect x="216" y="122" width="34" height="12" rx="5" fill="#e8b48a" />
    </g>

    <!-- bear -->
    <ellipse cx="140" cy="214" rx="20" ry="16" fill="#9a5f38" />
    <ellipse cx="192" cy="214" rx="20" ry="16" fill="#9a5f38" />
    <ellipse cx="166" cy="162" rx="58" ry="54" fill="#a8693f" />
    <ellipse cx="166" cy="176" rx="34" ry="32" fill="#c48a5a" stroke="none" />
    <!-- straps and paws -->
    <path d="M128 120c4 30 10 50 18 70M206 118c-4 30-6 50-10 70" fill="none" stroke="#5e5130" stroke-width="7" />
    <ellipse cx="132" cy="138" rx="14" ry="16" fill="#a8693f" />
    <ellipse cx="200" cy="138" rx="14" ry="16" fill="#a8693f" />
    <!-- head -->
    <circle cx="164" cy="94" r="42" fill="#a8693f" />
    <ellipse cx="164" cy="114" rx="20" ry="14" fill="#dcae80" />
    <ellipse cx="164" cy="105" rx="7.5" ry="5.5" fill="#2a1d14" />
    <path d="M152 120l4-3 4 3 4-3 4 3 4-3 4 3" fill="none" stroke-width="2.6" />
    <circle cx="148" cy="97" r="4" fill="#1a1612" />
    <circle cx="180" cy="97" r="4" fill="#1a1612" />
    <path d="M140 87l12 4M188 87l-12 4" fill="none" stroke-width="2.6" />
    <!-- helmet -->
    <path d="M114 88c0-32 22-52 50-52s50 20 50 52Z" fill="#7e8a5e" />
    <path d="M110 86h108c2 0 3 2 2 4l-2 6H110l-2-6c-1-2 0-4 2-4Z" fill="#5e6a44" />
    <path d="M118 94c-4 12-2 24 6 32" fill="none" stroke="#3a3a2a" stroke-width="3" />
    <!-- the helmet is grumpy too -->
    <path d="M146 58l12 5M182 58l-12 5" fill="none" stroke-width="2.6" />
    <circle cx="153" cy="66" r="2.6" fill="#1a1612" stroke="none" />
    <circle cx="175" cy="66" r="2.6" fill="#1a1612" stroke="none" />
    <path d="M152 76q12 7 24 0" fill="none" stroke-width="2.6" />
    <ellipse cx="141" cy="74" rx="5" ry="3" fill="#e6858a" stroke="none" opacity="0.8" />
    <ellipse cx="187" cy="74" rx="5" ry="3" fill="#e6858a" stroke="none" opacity="0.8" />
  </g>
  <!-- sweat -->
  <path d="M212 96c4 6 6 10 6 13a6 6 0 0 1-12 0c0-3 2-7 6-13Z" fill="#7cc4f0" stroke="#1a1612" stroke-width="2" />
  <path d="M100 104l-8-3M102 112l-9 1" stroke="#7cc4f0" stroke-width="3" stroke-linecap="round" />
</svg>

<style>
  .bear {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transition: transform 0.25s ease;
  }
</style>
