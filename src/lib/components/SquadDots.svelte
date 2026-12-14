<script lang="ts">
  // Squadmates' coloured ticks for a quest or one of its objectives.
  // Filled = done, ring = still needs it (tracked).
  import { squad } from '../stores/squad.svelte';
  let { taskId, objectiveId }: { taskId: string; objectiveId?: string } = $props();
  const dots = $derived(
    squad.others
      .map((m) => {
        const questDone = m.completed.has(taskId);
        const done = questDone || (objectiveId ? m.objectives.has(objectiveId) : false);
        const needs = !done && m.tracked.has(taskId);
        return done || needs ? { color: m.color, name: m.name, done } : null;
      })
      .filter((d) => d !== null),
  );
</script>

{#if dots.length}
  <span class="sqd">
    {#each dots as d (d.name + d.color)}
      <i class:done={d.done} style="--c:{d.color}" title="{d.name}: {d.done ? 'done' : 'needs it'}"></i>
    {/each}
  </span>
{/if}

<style>
  .sqd {
    display: inline-flex;
    gap: 3px;
    margin-left: 6px;
    vertical-align: middle;
  }
  i {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 2px solid var(--c);
    box-sizing: border-box;
  }
  i.done {
    background: var(--c);
  }
</style>
