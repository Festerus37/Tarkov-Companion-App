<script lang="ts">
  // Two-click confirm. Avoids window.confirm(), which webviews handle inconsistently.
  let {
    label,
    confirmLabel = 'Click again to confirm',
    onconfirm,
    class: cls = '',
    sub = '',
  }: { label: string; confirmLabel?: string; onconfirm: () => void; class?: string; sub?: string } = $props();
  let armed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  function click() {
    if (armed) {
      clearTimeout(timer);
      armed = false;
      onconfirm();
      return;
    }
    armed = true;
    timer = setTimeout(() => (armed = false), 3000);
  }
</script>

<button class="{cls}" class:armed onclick={click}>
  <span class="lbl">{armed ? confirmLabel : label}</span>
  {#if sub}<span class="sub">{armed ? 'Clicking again cannot be undone' : sub}</span>{/if}
</button>

<style>
  .lbl,
  .sub {
    display: block;
  }
  .sub {
    font-size: 0.7rem;
    font-weight: 400;
    letter-spacing: 0.02em;
    text-transform: none;
    opacity: 0.75;
    margin-top: 2px;
  }
  .armed {
    border-color: var(--bad);
    color: var(--bad);
  }
</style>
