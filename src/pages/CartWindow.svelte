<script lang="ts">
  // Raid cart window (opened by the overlay hotkey): the cart panel on its own, always on top.
  import CartPanel from '../lib/components/CartPanel.svelte';

  async function hide() {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    await getCurrentWebviewWindow().hide();
  }
</script>

<div class="cartwin">
  <div class="drag" data-tauri-drag-region></div>
  <CartPanel onclose={hide} allMates />
</div>

<style>
  .cartwin {
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--panel);
  }
  .drag {
    height: 10px;
    flex: none;
    cursor: move;
    background: #121314;
  }
  .cartwin :global(aside) {
    position: static;
    width: auto;
    flex: 1;
    min-height: 0;
    border: none;
    box-shadow: none;
    padding: 8px 12px;
  }
</style>
