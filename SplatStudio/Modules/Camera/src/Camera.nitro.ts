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
  /** Chooses the ultra-wide (0.5x) lens for the plain camera, used by photos and Camera-source scans. ARKit can't use it, so ARKit scans ignore this. Throws while recording or taking a photo, or when the device has no ultra-wide camera. */
  setWideLens(enabled: boolean): void
  /** Whether this device has a back ultra-wide camera. */
  wideLensAvailable(): boolean
  /** Whether ARKit scans can also map the room with Apple's RoomPlan: needs iOS 17 and a LiDAR scanner. */
  floorPlanAvailable(): boolean
  /** Whether the floor plan is on, as last chosen (remembered between launches). Off by default. */
  floorPlanEnabled(): boolean
  /** Turns the floor plan on or off for ARKit scans. While on, RoomPlan runs from the moment the preview opens and saves `<id>.room.json` beside the recording when it ends. Throws while recording. */
  setFloorPlan(enabled: boolean): void
  capture(): void
  startRecording(id: string): void
  stopRecording(): void
  recordingExists(relativePath: string): boolean
  /** Whether the ARKit pose file saved beside the recording exists. */
  posesExist(relativePath: string): boolean
  /** The lens report (JSON) saved beside a Camera-source recording: field of view, lens and format size. Undefined for ARKit scans, whose pose file carries the intrinsics. */
  lensInfo(relativePath: string): string | undefined
  /** Whether RoomPlan's room (`<id>.room.json`) was saved beside the recording, i.e. it was made with the floor plan on. */
  roomExists(relativePath: string): boolean
  /** Resolves once the room for a recording is settled: "saved" (`<id>.room.json` is there), "failed" (RoomPlan could not build or save it) or "none" (no floor plan for this recording, or it was discarded). RoomPlan builds the room a few seconds after the recording ends; without the floor plan this resolves at once. */
  waitForRoom(relativePath: string): Promise<string>
  /** PUTs the room saved beside a recording to a presigned HTTPS URL. Resolves once the server accepts it. */
  uploadRoom(relativePath: string, url: string): Promise<void>
  /** PUTs a saved scan's video, or its pose file, to a presigned HTTPS URL. Resolves once the server accepts it. */
  uploadScanFile(relativePath: string, poses: boolean, url: string): Promise<void>
  /** Opens an HTTPS URL in the system browser. */
  openUrl(url: string): void
  openRecording(relativePath: string): void
  listPhotos(): string[]
  photoPath(name: string): string
  openPhoto(name: string): void
}
