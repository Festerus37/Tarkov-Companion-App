<script lang="ts">
  // A layer's map symbol, for filter lists and legends.
  import { layerIconSvg } from './icons';
  import type { LayerId } from './markers';
  let { layer, color }: { layer: LayerId; color: string } = $props();
</script>

<span class="li" aria-hidden="true">{@html layerIconSvg(layer, color)}</span>

<style>
  .li {
    display: inline-flex;
    width: 18px;
    height: 18px;
    flex: none;
  }
  .li :global(svg) {
    width: 100%;
    height: 100%;
  }
</style>
