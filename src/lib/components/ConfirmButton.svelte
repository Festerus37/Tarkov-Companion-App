<script lang="ts">
  // Two-click confirm. Avoids window.confirm(), which webviews handle inconsistently.
  let { label, confirmLabel = 'Click again to confirm', onconfirm }: { label: string; confirmLabel?: string; onconfirm: () => void } = $props();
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

<button class:armed onclick={click}>{armed ? confirmLabel : label}</button>

<style>
  .armed {
    border-color: var(--bad);
    color: var(--bad);
  }
</style>
