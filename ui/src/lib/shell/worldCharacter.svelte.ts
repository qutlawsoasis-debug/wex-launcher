/**
 * Shared reactive state linking Wardrobe controls to the real 3D Wex_Player
 * standing on the pedestal inside WorldScene.svelte.
 */
export const worldCharacter = $state<{
  /** Extra Y rotation in degrees applied when dragging or clicking ±90° in Wardrobe. */
  turnDeg: number;
  /** Currently worn skin PNG as base64 (null = render default Steve/Alex). */
  skinBase64: string | null;
  /** Currently worn cape PNG as base64 (null = no cape). */
  capeBase64: string | null;
  /** True when the user picked the Slim (Alex, 3px arms) model. */
  slim: boolean;
  /** True while hovering the Enchanting Table hotspot on Home (triggers vanilla glow + book peek-open). */
  enchantHover: boolean;
  /** True once wex_scene.glb has loaded and the first 3D frame has rendered. */
  sceneReady: boolean;
}>({
  turnDeg: 0,
  skinBase64: null,
  capeBase64: null,
  slim: false,
  enchantHover: false,
  sceneReady: false,
});
