internal import ARKit
internal import Foundation

#if canImport(RoomPlan) && os(iOS)
internal import RoomPlan
#endif

/// SPIKE (openspec/changes/floor-plan, task 1.1): runs Apple's RoomPlan on the scan recorder's own ARSession from the
/// moment the preview opens, saves the room as `Scans/<id>.room.json` beside the poses when the recording ends, and logs
/// what it found and anything that shows it disturbed the recording. Lines start with "[roomplan-spike]" in the console
/// and are also written to `Scans/<id>.roomplan.log`, so a run without the debugger can still be read afterwards.
///
/// Runs only when the floor plan is turned on in the scan screen (`Camera.setFloorPlan`). The questions it answers: does RoomPlan take over the session's delegate (the recorder
/// needs every frame), change its configuration (video format, world alignment, a tracking reset that would break the
/// pose file), and does it produce a usable room while the phone also records video?
enum RoomPlanSpike {
  private static let logQueue = DispatchQueue(label: "com.example.splatstudio.roomplan-log")
  private static var lines: [String] = []

  /// Logs to the console and keeps the line for the scan's log file. Safe from any queue.
  static func log(_ message: String) {
    NSLog("[roomplan-spike] %@", message)
    let stamp = ISO8601DateFormatter.string(from: Date(), timeZone: .current, formatOptions: [.withFullTime, .withFractionalSeconds])
    logQueue.async { lines.append("\(stamp) \(message)") }
  }

  /// Writes the lines so far to `url` and starts a fresh log.
  static func flushLog(to url: URL) {
    logQueue.async {
      try? (lines.joined(separator: "\n") + "\n").write(to: url, atomically: true, encoding: .utf8)
      lines.removeAll()
    }
  }

  /// Whether RoomPlan can run here: iOS 17 (for a shared ARSession) and a LiDAR scanner.
  static var available: Bool {
    #if canImport(RoomPlan) && os(iOS)
    if #available(iOS 17.0, *) { return RoomCaptureSession.isSupported }
    #endif
    return false
  }

  /// Starts RoomPlan on `session`. Returns a handle to stop it, or nil when it cannot run. Call on the main queue.
  static func start(on session: ARSession, delegateIsRecorder: @escaping () -> Bool) -> RoomPlanSpikeHandle? {
    guard available else {
      log("not available (needs iOS 17 and LiDAR); scanning without it")
      return nil
    }
    #if canImport(RoomPlan) && os(iOS)
    if #available(iOS 17.0, *) {
      return RoomPlanRun(session: session, delegateIsRecorder: delegateIsRecorder)
    }
    #endif
    return nil
  }

  static func describe(_ configuration: ARConfiguration?) -> String {
    guard let configuration else { return "none" }
    let format = configuration.videoFormat
    var text = "\(type(of: configuration)) \(Int(format.imageResolution.width))x\(Int(format.imageResolution.height))@\(format.framesPerSecond)"
    if let world = configuration as? ARWorldTrackingConfiguration {
      text += " alignment=\(world.worldAlignment.rawValue) sceneReconstruction=\(world.sceneReconstruction.rawValue) planes=\(world.planeDetection.rawValue)"
    }
    return text
  }
}

protocol RoomPlanSpikeHandle: AnyObject {
  /// Where the room and the log go: set when a recording starts, so the room belongs to that scan.
  func attach(roomURL: URL, logURL: URL)
  /// Stops RoomPlan; the room is built and saved afterwards, if a recording was attached.
  func stop()
}

#if canImport(RoomPlan) && os(iOS)
@available(iOS 17.0, *)
private final class RoomPlanRun: NSObject, RoomCaptureSessionDelegate, RoomPlanSpikeHandle {
  /// RoomPlan holds its delegate weakly and reports the finished room after `stop()`, when the recorder has already let
  /// go of this run. Without this the result arrived at nobody (spike run of 2026-12-07 saved no room).
  private static var keepAlive: [RoomPlanRun] = []

  private let capture: RoomCaptureSession
  private var roomURL: URL?
  private var logURL: URL?
  private let started = Date()
  private var updates = 0

  init(session: ARSession, delegateIsRecorder: @escaping () -> Bool) {
    let before = RoomPlanSpike.describe(session.configuration)
    capture = RoomCaptureSession(arSession: session)
    super.init()
    capture.delegate = self
    var configuration = RoomCaptureSession.Configuration()
    // Our own scan guidance is on screen; RoomPlan's instructions would only be logged.
    configuration.isCoachingEnabled = false
    capture.run(configuration: configuration)
    Self.keepAlive.append(self)
    RoomPlanSpike.log("started with the preview; AR configuration before: \(before)")
    // Give RoomPlan a moment to reconfigure the session, then report what it changed.
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak session] in
      RoomPlanSpike.log("AR configuration after: \(RoomPlanSpike.describe(session?.configuration))")
      RoomPlanSpike.log("session delegate is still the recorder: \(delegateIsRecorder())")
    }
  }

  func attach(roomURL: URL, logURL: URL) {
    self.roomURL = roomURL
    self.logURL = logURL
    RoomPlanSpike.log(String(format: "recording started %.1f s after RoomPlan, %d room updates so far", Date().timeIntervalSince(started), updates))
  }

  func stop() {
    RoomPlanSpike.log(String(format: "stopping after %.1f s, %d room updates", Date().timeIntervalSince(started), updates))
    // Keep the AR session running: the recorder still owns it.
    capture.stop(pauseARSession: false)
  }

  func captureSession(_ session: RoomCaptureSession, didUpdate room: CapturedRoom) {
    updates += 1
  }

  func captureSession(_ session: RoomCaptureSession, didEndWith data: CapturedRoomData, error: (any Error)?) {
    RoomPlanSpike.log("ended; building the room")
    guard let roomURL, let logURL else {
      RoomPlanSpike.log("no recording was attached (the preview closed without one); nothing saved")
      release()
      return
    }
    if let error {
      RoomPlanSpike.log("ended with an error: \(error.localizedDescription)")
      RoomPlanSpike.flushLog(to: logURL)
      release()
      return
    }
    Task {
      do {
        let room = try await RoomBuilder(options: [.beautifyObjects]).capturedRoom(from: data)
        let encoded = try JSONEncoder().encode(room)
        try encoded.write(to: roomURL, options: .atomic)
        RoomPlanSpike.log("saved \(roomURL.lastPathComponent), \(encoded.count / 1024) KB")
        RoomPlanSpike.log(Self.summary(room))
      } catch {
        RoomPlanSpike.log("could not build or save the room: \(error.localizedDescription)")
      }
      RoomPlanSpike.flushLog(to: logURL)
      await MainActor.run { self.release() }
    }
  }

  private func release() {
    DispatchQueue.main.async { Self.keepAlive.removeAll { $0 === self } }
  }

  /// Counts and sizes, so one log line says whether the result is worth a floor plan.
  private static func summary(_ room: CapturedRoom) -> String {
    let walls = room.walls.map { String(format: "%.2f", $0.dimensions.x) }.joined(separator: ", ")
    let sections = room.sections.map { "\($0.label)" }.joined(separator: ", ")
    let objects = Dictionary(grouping: room.objects, by: { "\($0.category)" }).map { "\($0.key)×\($0.value.count)" }.sorted().joined(separator: ", ")
    return "walls \(room.walls.count) [\(walls) m], doors \(room.doors.count), windows \(room.windows.count), openings \(room.openings.count), "
      + "floors \(room.floors.count), objects \(room.objects.count) [\(objects)], sections [\(sections)]"
  }
}
#endif
