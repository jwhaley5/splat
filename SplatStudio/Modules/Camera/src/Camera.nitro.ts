import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/Camera'

@iOS({ language: 'swift', implementation: { className: 'HybridCamera' } })
export declare class Camera extends View {
  public constructor()
  onStatusChange?: (message: string) => void
  onRecordingEvent?: (event: string) => void
  /** ARKit tracking quality while scanning: normal, initializing, excessiveMotion, insufficientFeatures, relocalizing or notAvailable. */
  onTrackingChange?: (state: string) => void
  /** Scan mode previews and records through ARKit, which also saves a pose file beside the video. Photo mode uses the plain camera. */
  setScanMode(enabled: boolean): void
  capture(): void
  startRecording(id: string): void
  stopRecording(): void
  recordingExists(relativePath: string): boolean
  /** Whether the ARKit pose file saved beside the recording exists. */
  posesExist(relativePath: string): boolean
  /** PUTs a saved scan's video, or its pose file, to a presigned HTTPS URL. Resolves once the server accepts it. */
  uploadScanFile(relativePath: string, poses: boolean, url: string): Promise<void>
  /** Opens an HTTPS URL in the system browser. */
  openUrl(url: string): void
  openRecording(relativePath: string): void
  listPhotos(): string[]
  photoPath(name: string): string
  openPhoto(name: string): void
}
