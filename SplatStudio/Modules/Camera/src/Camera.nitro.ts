import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/Camera'

@iOS({ language: 'swift', implementation: { className: 'HybridCamera' } })
export declare class Camera extends View {
  public constructor()
  onStatusChange?: (message: string) => void
  capture(): void
  listPhotos(): string[]
  photoPath(name: string): string
  openPhoto(name: string): void
}
