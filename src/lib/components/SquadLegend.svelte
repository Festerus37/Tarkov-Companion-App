<script lang="ts">
  import { t as _ } from '../i18n/index.svelte';
  // Player names in their squad colours. Nothing when not in a squad.
  import { squad } from '../stores/squad.svelte';
  let { dim = [] as string[] }: { dim?: string[] } = $props();
</script>

{#if squad.session}
  <div class="sq-legend">
    <span style="--c:{squad.color}"><i></i>{_('You')}</span>
    {#each squad.others as m (m.id)}
      <span style="--c:{m.color}" class:dim={dim.includes(m.id)}><i></i>{m.name}</span>
    {/each}
  </div>
{/if}

<style>
  .sq-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    font-size: 0.8rem;
    align-items: center;
  }
  span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--c);
    font-weight: 600;
  }
  span.dim {
    opacity: 0.4;
  }
  i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--c);
  }
</style>
