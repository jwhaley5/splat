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
  /** Whether the floor plan is on, as last chosen (remembered between launches). On by default. */
  floorPlanEnabled(): boolean
  /** Called with JSON `{type: "roomSaved" | "roomSkipped" | "roomFailed", id, message?}` when a floor-plan pass ends. Each pass sends exactly one. */
  onFloorPlanEvent?: (event: string) => void
  /** Turns the floor plan on or off for ARKit scans. A preference only: RoomPlan never runs during the walk. When a scan is stopped with it on, the scan screen offers a floor-plan pass for it. Throws while recording. */
  setFloorPlan(enabled: boolean): void
  /** Whether a scan can still be mapped: it was recorded in the AR session that is still the current one (not reopened, relaunched or interrupted since). */
  floorPlanCanMap(relativePath: string): boolean
  /** Presents the guided RoomPlan pass (Apple's RoomCaptureView on the scan's own AR session), which saves `<id>.room.json` beside the recording when the owner saves it. Throws while recording or another pass is showing, or when the scan can no longer be mapped. */
  startFloorPlanPass(id: string, relativePath: string): void
  capture(): void
  startRecording(id: string): void
  stopRecording(): void
  recordingExists(relativePath: string): boolean
  /** Whether the ARKit pose file saved beside the recording exists. */
  posesExist(relativePath: string): boolean
  /** The lens report (JSON) saved beside a Camera-source recording: field of view, lens and format size. Undefined for ARKit scans, whose pose file carries the intrinsics. */
  lensInfo(relativePath: string): string | undefined
  /** The size in bytes of each file saved for a recording, as JSON: `video`, `poses`, `room`, `model` and `lens`. A missing file counts as 0. */
  fileSizes(relativePath: string): string
  /** Deletes a recording and every file saved beside it (poses, room, RoomPlan log and lens report). Missing files are skipped. */
  deleteRecording(relativePath: string): void
  /** Whether RoomPlan's room (`<id>.room.json`) was saved beside the recording, i.e. it was made with the floor plan on. */
  roomExists(relativePath: string): boolean
  /** Resolves with "saved" (`<id>.room.json` is there), "skipped" (the owner left the pass), "failed" (the pass or the save failed) or "none" (no pass was run for this recording, or it was discarded). Waits only while a pass is running; otherwise it answers at once. */
  waitForRoom(relativePath: string): Promise<string>
  /** PUTs the room saved beside a recording to a presigned HTTPS URL. Resolves once the server accepts it. */
  uploadRoom(relativePath: string, url: string): Promise<void>
  /** PUTs a saved scan's video, or its pose file, to a presigned HTTPS URL. Resolves once the server accepts it. */
  uploadScanFile(relativePath: string, poses: boolean, url: string): Promise<void>
  /** Starts a room-only pass: Apple's RoomCaptureView on its own AR session, with no video, for a room with no walk. Ends with one onFloorPlanEvent for `id`; a saved room is `<id>.room.json` and a 3D model `<id>.room.usdz`. Throws while recording, while another pass is up, or without LiDAR. */
  startRoomScan(id: string): void
  /** The walls, doors, windows, openings, objects and floors in a saved room, counted, as JSON. Undefined when there is no room file. */
  roomCounts(relativePath: string): string | undefined
  /** Whether a room-only scan's 3D model (`<id>.room.usdz`) was saved. */
  roomModelExists(relativePath: string): boolean
  /** Opens a room-only scan's 3D model in Quick Look, which can also share it. Throws when the model is missing. */
  openRoomModel(relativePath: string): void
  /** Camera access: "granted", "denied" (refused; Settings can turn it back on), "restricted" (blocked by Screen Time or device management, which the app's Settings page cannot change) or "undetermined" (not asked yet). */
  cameraPermission(): string
  /** Shows the system camera prompt if it has not been answered yet, and resolves with whether access is granted. */
  requestCameraPermission(): Promise<boolean>
  /** Opens this app's page in Settings, where camera access can be turned back on. */
  openAppSettings(): void
  /** Opens an HTTPS URL in the system browser. */
  openUrl(url: string): void
  openRecording(relativePath: string): void
  listPhotos(): string[]
  photoPath(name: string): string
  openPhoto(name: string): void
}
