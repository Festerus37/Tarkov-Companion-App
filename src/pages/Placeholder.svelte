<script lang="ts">
  let { title, note }: { title: string; note: string } = $props();
</script>

<div class="scroll-page">
  <h1>{title}</h1>
  <p class="muted">{note}</p>
</div>
