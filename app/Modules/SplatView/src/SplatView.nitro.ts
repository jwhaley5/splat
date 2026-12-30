import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/SplatView'

@iOS({ language: 'swift', implementation: { className: 'HybridSplatView' } })
export declare class SplatView extends View {
  public constructor()
  /** JSON events: downloading (progress 0 to 1), loading, ready (gaussians) and failed (message). */
  onStateChange?: (event: string) => void
  /** Downloads a splat PLY from an HTTPS link, keeps it in the cache under cacheKey, and shows it. A key is `<scanId>_<version>`; saving a new version removes the scan's older ones. */
  load(url: string, cacheKey: string): void
  /** Shows a small studio room generated in code (no download), for the opening page. The same room every time. */
  showSample(): void
  /** Background behind the splat as `#RRGGBB`. Defaults to black. */
  sceneBackground: string
  /** Turns the scene slowly while nobody is touching it. Off by default. */
  autoRotate: boolean
  /** Asks for landscape while the view is on screen and portrait when it leaves. Off by default. */
  opensInLandscape: boolean
  /** Turns off the navigation stack's swipe-back while the view is on screen, so drags only move the camera. Off by default. */
  disablesBackSwipe: boolean
  /** Called after each camera gesture with JSON naming what it moved, `{orbit, zoom, pan}` as booleans, or `{reset: true}` after a double-tap. */
  onCameraGesture?: (gesture: string) => void
  /** Condenses the scene out of a swirl of sparks. Called before the splat is ready, it plays as the splat appears. Does nothing with Reduce Motion on. */
  assemble(): void
  /** Flings the scene apart into sparks and lets it settle back together, as a celebration. Does nothing with Reduce Motion on. */
  burst(): void
  /** Returns the camera to its starting view. */
  resetView(): void
  /** Opens the system share sheet with the stored splat as `<name>.ply` (Save to Files, AirDrop). Throws when the splat is not stored yet. */
  shareSplat(cacheKey: string, name: string): void
}
