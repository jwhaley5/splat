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
  /** Returns the camera to its starting view. */
  resetView(): void
  /** Opens the system share sheet with the stored splat as `<name>.ply` (Save to Files, AirDrop). Throws when the splat is not stored yet. */
  shareSplat(cacheKey: string, name: string): void
}
