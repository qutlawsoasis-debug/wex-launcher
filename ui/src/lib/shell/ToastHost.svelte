<!--
  The single crafted notice bar pinned high ABOVE all sidebars, Dock and TopNav
  (z-index: 120) so warnings/errors are never hidden behind menus.
-->
<script lang="ts">
  import { toasts } from './toast.svelte';
</script>

<div class="toast" class:show={!!toasts.current} class:multi={!!toasts.current?.detail} role="status" aria-live="polite">
  {#if toasts.current}
    {#key toasts.current.id}
      <span class="bar" aria-hidden="true"></span>
      <div class="body">
        <b>{toasts.current.title}</b>
        {#if toasts.current.detail}<span>{toasts.current.detail}</span>{/if}
      </div>
      {#if toasts.current.action}
        {@const action = toasts.current.action}
        <button type="button" onclick={() => { action.run(); toasts.dismiss(); }}>{action.label}</button>
      {/if}
    {/key}
  {/if}
</div>

<style>
  .toast {
    position: fixed;
    top: 52px;
    right: 20px;
    z-index: 120;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 11px 14px 11px 12px;
    border-radius: 5px;
    background: linear-gradient(180deg, rgba(35, 28, 23, 0.96) 0%, rgba(22, 18, 14, 0.98) 100%);
    border: 1px solid #0c0907;
    box-shadow:
      0 14px 36px rgba(0, 0, 0, 0.56),
      0 3px 0 rgba(10, 8, 6, 0.72),
      inset 0 1px 0 rgba(244, 214, 168, 0.24);
    color: #f4ede1;
    font-size: 13px;
    max-width: min(440px, calc(100vw - 40px));
    transition:
      opacity 180ms cubic-bezier(0.16, 1, 0.3, 1),
      transform 240ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .toast:not(.show) {
    opacity: 0;
    transform: translateY(-10px) scale(0.97);
    pointer-events: none;
  }
  .bar {
    flex: none;
    width: 3px;
    align-self: stretch;
    border-radius: 1px;
    background: #e6aa52;
  }
  .body {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  b {
    font-weight: 600;
    color: #f7f1e6;
    line-height: 1.25;
  }
  span {
    color: rgba(244, 230, 206, 0.72);
    font-size: 12px;
    line-height: 1.3;
  }
  button {
    flex: none;
    height: 28px;
    padding: 0 12px;
    border: 1px solid rgba(10, 8, 6, 0.6);
    border-radius: 4px;
    background: rgba(244, 226, 198, 0.12);
    color: #f7f1e6;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: inset 0 1px 0 rgba(244, 226, 198, 0.18), 0 2px 0 rgba(10, 8, 6, 0.55);
    transition: background-color 120ms ease, transform 120ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  button:hover {
    background: rgba(244, 226, 198, 0.22);
    transform: translateY(-1px);
  }
  button:active {
    transform: translateY(1px);
  }
</style>
