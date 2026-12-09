internal import ARKit
internal import Foundation
internal import UIKit

#if canImport(RoomPlan) && os(iOS)
internal import RoomPlan
#endif

/// Runs the guided floor-plan pass (openspec/changes/floor-plan, task 2.5) and keeps track of the rooms it saves.
///
/// The pass is Apple's `RoomCaptureView` on the scan recorder's own ARSession, presented full screen once a walk has
/// stopped (or from the scan's Review). RoomPlan never runs during a walk. The pass writes `Scans/<id>.room.json` when
/// the owner saves it, and its own log to `Scans/<id>.roomplan.log`. Console lines start with "[floorplan]".
enum FloorPlan {
  fileprivate static let logQueue = DispatchQueue(label: "com.example.splatstudio.floorplan-log")

  static func note(_ message: String) {
    NSLog("[floorplan] %@", message)
  }

  /// Counts and sizes, so the console says what a configuration looked like.
  static func describe(_ configuration: ARConfiguration?) -> String {
    guard let configuration else { return "none" }
    let format = configuration.videoFormat
    var text = "\(type(of: configuration)) \(Int(format.imageResolution.width))x\(Int(format.imageResolution.height))@\(format.framesPerSecond)"
    if let world = configuration as? ARWorldTrackingConfiguration {
      text += " alignment=\(world.worldAlignment.rawValue) sceneReconstruction=\(world.sceneReconstruction.rawValue) planes=\(world.planeDetection.rawValue)"
    }
    return text
  }

  /// Whether RoomPlan can run here: iOS 17 (for a shared ARSession) and a LiDAR scanner.
  static var available: Bool {
    #if canImport(RoomPlan) && os(iOS)
    if #available(iOS 17.0, *) { return RoomCaptureSession.isSupported }
    #endif
    return false
  }

  /// The pass for one scan, not yet on screen. Nil when RoomPlan cannot run here. Call on the main queue. `ownsSession`
  /// is set for a room-only pass, whose AR session is its own and is paused when it ends; `modelURL` asks for the 3D model.
  static func makePass(arSession: ARSession, ownsSession: Bool, roomURL: URL, logURL: URL, modelURL: URL?, onEnd: @escaping (String, String?) -> Void) -> UIViewController? {
    #if canImport(RoomPlan) && os(iOS)
    if #available(iOS 17.0, *) {
      return FloorPlanPassController(arSession: arSession, ownsSession: ownsSession, roomURL: roomURL, logURL: logURL, modelURL: modelURL, onEnd: onEnd)
    }
    #endif
    return nil
  }

  // MARK: Room outcomes (main queue only)

  private enum RoomState {
    case building
    case discarded
    case settled(String)
  }

  /// What became of each scan's room, keyed by the room file's path. A pass marks its room as building, so the upload
  /// waits for it; a scan without a pass answers from the file on disk.
  private static var rooms: [String: RoomState] = [:]
  private static var roomWaiters: [String: [(String) -> Void]] = [:]

  /// A floor-plan pass for this room has started: its outcome is on the way.
  static func roomBuilding(_ room: URL) {
    rooms[room.path] = .building
  }

  /// Whether the recording behind `room` was interrupted or discarded, so nothing may be written for it.
  static func roomDiscarded(_ room: URL) -> Bool {
    if case .discarded = rooms[room.path] { return true }
    return false
  }

  /// The pass ended with "saved", "skipped" or "failed". Nothing is recorded for a discarded recording.
  static func settle(_ room: URL, _ outcome: String, log: FloorPlanLog, logURL: URL) {
    guard !roomDiscarded(room) else { return }
    rooms[room.path] = .settled(outcome)
    note("room outcome for \(room.lastPathComponent): \(outcome)")
    roomWaiters.removeValue(forKey: room.path)?.forEach { $0(outcome) }
    log.write(to: logURL)
  }

  /// The recording was interrupted or discarded: removes its room and log, now or once anything already on its way
  /// to disk has landed (file writes go through `logQueue`, after this check), and stops any later write.
  static func discardRoom(_ room: URL, log logURL: URL) {
    let wasAttached = rooms[room.path] != nil
    if case .discarded = rooms[room.path] { return }
    rooms[room.path] = .discarded
    if wasAttached { note("recording discarded; removing \(room.lastPathComponent) and its log") }
    roomWaiters.removeValue(forKey: room.path)?.forEach { $0("none") }
    logQueue.async {
      try? FileManager.default.removeItem(at: room)
      try? FileManager.default.removeItem(at: logURL)
    }
  }

  /// Writes the room's file through `logQueue`, so a later `discardRoom` removes it after it lands. Call on main.
  static func writeRoom(_ data: Data, to room: URL, then done: @escaping (Error?) -> Void) {
    logQueue.async {
      var failure: Error?
      do { try data.write(to: room, options: .atomic) } catch { failure = error }
      DispatchQueue.main.async { done(failure) }
    }
  }

  /// Calls `done` with "saved", "skipped", "failed" or "none" once the room for `room` is settled. A room whose pass is
  /// running waits for it; a recording that was never passed answers at once from the file on disk.
  static func whenRoomSettled(_ room: URL, _ done: @escaping (String) -> Void) {
    switch rooms[room.path] {
    case .building: roomWaiters[room.path, default: []].append(done)
    case .discarded: done("none")
    case .settled(let outcome): done(outcome)
    case nil: done(FileManager.default.fileExists(atPath: room.path) ? "saved" : "none")
    }
  }
}

/// One pass's own log: a line per step, written beside its room when the pass ends. Main queue only.
final class FloorPlanLog {
  private var lines: [String] = []

  func log(_ message: String) {
    FloorPlan.note(message)
    let stamp = ISO8601DateFormatter.string(from: Date(), timeZone: .current, formatOptions: [.withFullTime, .withFractionalSeconds])
    lines.append("\(stamp) \(message)")
  }

  func write(to url: URL) {
    let text = lines.joined(separator: "\n") + "\n"
    FloorPlan.logQueue.async { try? text.write(to: url, atomically: true, encoding: .utf8) }
  }
}

/// Runs `work` on the main queue, at once when already there. For state that only the main queue touches.
func onMainQueue<T>(_ work: () throws -> T) rethrows -> T {
  if Thread.isMainThread { return try work() }
  return try DispatchQueue.main.sync(execute: work)
}

#if canImport(RoomPlan) && os(iOS)
/// The guided pass: Apple's `RoomCaptureView` on the scan's own ARSession, with coaching on and a Cancel and Done bar.
/// Done stops the capture without pausing the session, RoomPlan builds a 3D preview, and Save writes the room. Every pass
/// ends exactly once, with "saved", "skipped" or "failed" passed to `onEnd`, and is then dismissed.
@available(iOS 17.0, *)
final class FloorPlanPassController: UIViewController, RoomCaptureViewDelegate {
  private enum State {
    case presenting
    case capturing
    case building
    case saving
    case done
  }

  private let arSession: ARSession
  private let ownsSession: Bool
  private let roomURL: URL
  private let logURL: URL
  private let modelURL: URL?
  private let onEnd: (String, String?) -> Void
  private let log = FloorPlanLog()
  private var state = State.presenting
  private var captured: CapturedRoom?
  private var captureView: RoomCaptureView?
  private let cancelButton = UIButton(configuration: .gray())
  private let primaryButton = UIButton(configuration: .filled())

  init(arSession: ARSession, ownsSession: Bool, roomURL: URL, logURL: URL, modelURL: URL?, onEnd: @escaping (String, String?) -> Void) {
    self.arSession = arSession
    self.ownsSession = ownsSession
    self.roomURL = roomURL
    self.logURL = logURL
    self.modelURL = modelURL
    self.onEnd = onEnd
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .fullScreen
    // Only the buttons end the pass: a swipe would dismiss it without an outcome.
    isModalInPresentation = true
    NotificationCenter.default.addObserver(self, selector: #selector(resignActive), name: UIApplication.willResignActiveNotification, object: nil)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }
  deinit { NotificationCenter.default.removeObserver(self) }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    let capture = RoomCaptureView(frame: view.bounds, arSession: arSession)
    capture.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    capture.delegate = self
    view.addSubview(capture)
    captureView = capture

    var cancel = UIButton.Configuration.gray()
    cancel.title = "Cancel"
    cancelButton.configuration = cancel
    cancelButton.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)
    var primary = UIButton.Configuration.filled()
    primary.title = "Done"
    primaryButton.configuration = primary
    primaryButton.isEnabled = false
    primaryButton.addTarget(self, action: #selector(primaryTapped), for: .touchUpInside)

    let bar = UIStackView(arrangedSubviews: [cancelButton, primaryButton])
    bar.axis = .horizontal
    bar.distribution = .fillEqually
    bar.spacing = 12
    bar.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(bar)
    NSLayoutConstraint.activate([
      bar.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 16),
      bar.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
      bar.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
      bar.heightAnchor.constraint(equalToConstant: 50),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard state == .presenting, let captureView else { return }
    state = .capturing
    var configuration = RoomCaptureSession.Configuration()
    configuration.isCoachingEnabled = true
    captureView.captureSession.run(configuration: configuration)
    // Done stays off until the capture is running; nothing else turns it on before the preview's Save.
    primaryButton.isEnabled = true
    log.log("pass started with coaching on; AR configuration \(FloorPlan.describe(arSession.configuration))")
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    end("failed", message: "The floor plan pass closed before it finished.")
  }

  @objc private func primaryTapped() {
    switch state {
    case .capturing:
      state = .building
      primaryButton.isEnabled = false
      log.log("Done: stopping the capture and keeping the AR session")
      captureView?.captureSession.stop(pauseARSession: false)
    case .building:
      save()
    case .presenting, .saving, .done:
      break
    }
  }

  @objc private func cancelTapped() {
    guard state != .saving else { return }
    end("skipped")
  }

  /// Leaving the app stops the capture now, so the AR session is not paused mid-capture; the preview still follows.
  @objc private func resignActive() {
    guard state == .capturing else { return }
    log.log("app resigned active: stopping the capture")
    state = .building
    primaryButton.isEnabled = false
    captureView?.captureSession.stop(pauseARSession: false)
  }

  private func save() {
    guard let room = captured else { return }
    state = .saving
    primaryButton.isEnabled = false
    cancelButton.isEnabled = false
    let encoded: Data
    do {
      encoded = try JSONEncoder().encode(room)
    } catch {
      end("failed", message: "Could not encode the room: \(error.localizedDescription)")
      return
    }
    FloorPlan.writeRoom(encoded, to: roomURL) { [self] error in
      if let error {
        end("failed", message: "Could not save the room: \(error.localizedDescription)")
      } else if let modelURL {
        log.log("saved \(roomURL.lastPathComponent), \(encoded.count / 1024) KB; exporting the 3D model")
        exportModel(room, to: modelURL)
      } else {
        log.log("saved \(roomURL.lastPathComponent), \(encoded.count / 1024) KB")
        end("saved")
      }
    }
  }

  /// Writes the room as a 3D model off the main queue. A model that cannot be written keeps the room: the scan is
  /// still saved, without its model.
  private func exportModel(_ room: CapturedRoom, to url: URL) {
    DispatchQueue.global(qos: .userInitiated).async { [self] in
      var failure: Error?
      do { try room.export(to: url) } catch {
        failure = error
        try? FileManager.default.removeItem(at: url)
      }
      DispatchQueue.main.async { [self] in
        if let failure {
          log.log("could not export the 3D model: \(failure.localizedDescription)")
        } else {
          log.log("exported \(url.lastPathComponent)")
        }
        end("saved")
      }
    }
  }

  /// Ends the pass once: stops a capture still running, writes the log, reports the outcome, then dismisses.
  private func end(_ outcome: String, message: String? = nil) {
    guard state != .done else { return }
    if state == .capturing { captureView?.captureSession.stop(pauseARSession: false) }
    state = .done
    log.log("pass ended: \(outcome)" + (message.map { " (\($0))" } ?? ""))
    FloorPlan.settle(roomURL, outcome, log: log, logURL: logURL)
    // A room-only pass owns its session, so the camera is released before the caller resumes it.
    if ownsSession { arSession.pause() }
    onEnd(outcome, message)
    if !isBeingDismissed, presentingViewController != nil { dismiss(animated: true) }
  }

  func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: (any Error)?) -> Bool {
    guard state == .building else { return false }
    if let error {
      end("failed", message: "RoomPlan could not finish: \(error.localizedDescription)")
      return false
    }
    log.log("capture stopped; RoomPlan is building the room")
    return true
  }

  func captureView(didPresent processedResult: CapturedRoom, error: (any Error)?) {
    guard state == .building else { return }
    if let error {
      end("failed", message: "RoomPlan could not build the room: \(error.localizedDescription)")
      return
    }
    captured = processedResult
    log.log(Self.summary(processedResult))
    var primary = primaryButton.configuration
    primary?.title = "Save"
    primaryButton.configuration = primary
    primaryButton.isEnabled = true
  }

  /// Counts and sizes, so one log line says whether the result is worth a floor plan.
  private static func summary(_ room: CapturedRoom) -> String {
    let walls = room.walls.map { String(format: "%.2f", $0.dimensions.x) }.joined(separator: ", ")
    let sections = room.sections.map { "\($0.label)" }.joined(separator: ", ")
    let objects = Dictionary(grouping: room.objects, by: { "\($0.category)" }).map { "\($0.key)×\($0.value.count)" }.sorted().joined(separator: ", ")
    return "room: walls \(room.walls.count) [\(walls) m], doors \(room.doors.count), windows \(room.windows.count), openings \(room.openings.count), "
      + "floors \(room.floors.count), objects \(room.objects.count) [\(objects)], sections [\(sections)]"
  }
}
#endif
