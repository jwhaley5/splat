internal import ARKit
internal import AVFoundation
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import QuickLook
internal import SceneKit
internal import UIKit

final class HybridCamera: HybridCameraSpec {
  typealias AllowedChildrenType = Never
  let view = CameraPreview()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  var onStatusChange: (any Callback<String, Void>)? {
    didSet {
      view.onStatus = { [weak self] message in
        do { try self?.onStatusChange?.callSync(message) }
        catch { NSLog("Camera status callback failed: %@", String(describing: error)) }
      }
    }
  }
  var onRecordingEvent: (any Callback<String, Void>)? {
    didSet {
      view.onRecordingEvent = { [weak self] event in
        do { try self?.onRecordingEvent?.callSync(event) }
        catch { NSLog("Recording callback failed: %@", String(describing: error)) }
      }
    }
  }
  var onTrackingChange: (any Callback<String, Void>)? {
    didSet {
      view.onTracking = { [weak self] state in
        do { try self?.onTrackingChange?.callSync(state) }
        catch { NSLog("Tracking callback failed: %@", String(describing: error)) }
      }
    }
  }
  private var previewController: PhotoPreviewController?
  var onFloorPlanEvent: (any Callback<String, Void>)?
  /// The floor-plan pass on screen, if any. Main queue only.
  private var floorPlanPass: UIViewController?
  /// Whether that pass is room-only, so the plain camera it released is resumed when it ends. Main queue only.
  private var floorPlanPassIsRoomOnly = false

  func setScanMode(enabled: Bool) throws { view.setScanMode(enabled) }
  func setWideLens(enabled: Bool) throws { try view.setWideLens(enabled) }
  func wideLensAvailable() throws -> Bool { CameraPreview.ultraWideCamera != nil }
  func floorPlanAvailable() throws -> Bool { FloorPlan.available }
  func floorPlanEnabled() throws -> Bool { view.floorPlanEnabled }
  func setFloorPlan(enabled: Bool) throws { try view.setFloorPlan(enabled) }
  func floorPlanCanMap(relativePath: String) throws -> Bool {
    FloorPlan.available && view.floorPlanCanMap(relativePath)
  }
  func startFloorPlanPass(id: String, relativePath: String) throws {
    guard id.range(of: "^[A-Za-z0-9-]+$", options: .regularExpression) != nil, relativePath == "Scans/\(id).mov" else {
      throw RuntimeError("Invalid scan identifier")
    }
    try onMainQueue {
      guard floorPlanPass == nil else { throw RuntimeError("A floor plan is already being mapped") }
      guard FloorPlan.available else { throw RuntimeError("Floor plans need iOS 17 and a LiDAR scanner") }
      try view.checkFloorPlanCanMap(relativePath)
      let roomURL = try CaptureFiles.roomURL(forRecording: relativePath)
      let logURL = try CaptureFiles.roomLogURL(forRecording: relativePath)
      let presenter = try topPresenter(for: "Unable to show the floor plan pass")
      guard let pass = FloorPlan.makePass(arSession: view.arSession, ownsSession: false, roomURL: roomURL, logURL: logURL, modelURL: nil, onEnd: { [weak self] outcome, message in
        self?.finishFloorPlanPass(id: id, outcome: outcome, message: message)
      }) else { throw RuntimeError("Floor plans need iOS 17 and a LiDAR scanner") }
      FloorPlan.roomBuilding(roomURL)
      floorPlanPass = pass
      presenter.present(pass, animated: true)
    }
  }
  func startRoomScan(id: String) throws {
    guard id.range(of: "^[A-Za-z0-9-]+$", options: .regularExpression) != nil else { throw RuntimeError("Invalid scan identifier") }
    try onMainQueue {
      guard floorPlanPass == nil else { throw RuntimeError("A room is already being mapped") }
      guard FloorPlan.available else { throw RuntimeError("Room scans need iOS 17 and a LiDAR scanner") }
      try view.checkRoomScanCanStart()
      let relativePath = "Scans/\(id).mov"
      let roomURL = try CaptureFiles.roomURL(forRecording: relativePath)
      let logURL = try CaptureFiles.roomLogURL(forRecording: relativePath)
      let modelURL = try CaptureFiles.roomModelURL(forRecording: relativePath)
      let presenter = try topPresenter(for: "Unable to show the room scan")
      // A room-only pass has an AR session of its own, so the plain camera is released first, synchronously.
      guard let pass = FloorPlan.makePass(arSession: ARSession(), ownsSession: true, roomURL: roomURL, logURL: logURL, modelURL: modelURL, onEnd: { [weak self] outcome, message in
        self?.finishFloorPlanPass(id: id, outcome: outcome, message: message)
      }) else { throw RuntimeError("Room scans need iOS 17 and a LiDAR scanner") }
      view.releaseCameraForRoomScan()
      FloorPlan.roomBuilding(roomURL)
      floorPlanPass = pass
      floorPlanPassIsRoomOnly = true
      presenter.present(pass, animated: true)
    }
  }
  func roomCounts(relativePath: String) throws -> String? {
    let url = try CaptureFiles.roomURL(forRecording: relativePath)
    guard let data = try? Data(contentsOf: url),
      let room = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
    var counts: [String: Int] = [:]
    for key in ["walls", "doors", "windows", "openings", "objects", "floors"] {
      counts[key] = (room[key] as? [Any])?.count ?? 0
    }
    let json = try JSONSerialization.data(withJSONObject: counts)
    return String(data: json, encoding: .utf8)
  }
  func roomModelExists(relativePath: String) throws -> Bool {
    FileManager.default.fileExists(atPath: try CaptureFiles.roomModelURL(forRecording: relativePath).path)
  }
  func openRoomModel(relativePath: String) throws {
    let url = try CaptureFiles.roomModelURL(forRecording: relativePath)
    guard FileManager.default.fileExists(atPath: url.path) else { throw RuntimeError("The 3D model no longer exists") }
    try showPreview(url)
  }
  func capture() throws { view.capture() }
  func startRecording(id: String) throws { try view.startRecording(id: id) }
  func stopRecording() throws { try view.stopRecording() }
  func recordingExists(relativePath: String) throws -> Bool {
    let url = try CaptureFiles.recordingURL(relativePath)
    return FileManager.default.fileExists(atPath: url.path)
  }
  func posesExist(relativePath: String) throws -> Bool {
    FileManager.default.fileExists(atPath: try CaptureFiles.posesURL(forRecording: relativePath).path)
  }
  func lensInfo(relativePath: String) throws -> String? {
    guard let data = try? Data(contentsOf: try CaptureFiles.lensURL(forRecording: relativePath)) else { return nil }
    return String(data: data, encoding: .utf8)
  }

  func fileSizes(relativePath: String) throws -> String {
    let sizes: [String: Int] = [
      "video": Self.fileSize(try CaptureFiles.recordingURL(relativePath)),
      "poses": Self.fileSize(try CaptureFiles.posesURL(forRecording: relativePath)),
      "room": Self.fileSize(try CaptureFiles.roomURL(forRecording: relativePath)),
      "model": Self.fileSize(try CaptureFiles.roomModelURL(forRecording: relativePath)),
      "lens": Self.fileSize(try CaptureFiles.lensURL(forRecording: relativePath)),
    ]
    let data = try JSONSerialization.data(withJSONObject: sizes)
    return String(data: data, encoding: .utf8) ?? "{}"
  }

  func deleteRecording(relativePath: String) throws {
    try view.checkNotRecording(relativePath: relativePath)
    let files = [
      try CaptureFiles.recordingURL(relativePath),
      try CaptureFiles.posesURL(forRecording: relativePath),
      try CaptureFiles.lensURL(forRecording: relativePath),
      try CaptureFiles.roomModelURL(forRecording: relativePath),
    ]
    // The room and its log go through the floor-plan bookkeeping. A room still being built must not be written after a
    // plain delete, and a wait for it must be answered. discardRoom runs on main and queues the removal behind any write
    // already on its way, so this waits for main and then removes the files.
    let room = try CaptureFiles.roomURL(forRecording: relativePath)
    let log = try CaptureFiles.roomLogURL(forRecording: relativePath)
    let discardRoom = { FloorPlan.discardRoom(room, log: log) }
    if Thread.isMainThread { discardRoom() } else { DispatchQueue.main.sync(execute: discardRoom) }
    for file in files where FileManager.default.fileExists(atPath: file.path) {
      try FileManager.default.removeItem(at: file)
    }
  }

  private static func fileSize(_ url: URL) -> Int {
    (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? Int) ?? 0
  }

  func roomExists(relativePath: String) throws -> Bool {
    FileManager.default.fileExists(atPath: try CaptureFiles.roomURL(forRecording: relativePath).path)
  }

  func waitForRoom(relativePath: String) throws -> any Promise<String> {
    let room = try CaptureFiles.roomURL(forRecording: relativePath)
    return .async {
      await withCheckedContinuation { continuation in
        DispatchQueue.main.async { FloorPlan.whenRoomSettled(room) { continuation.resume(returning: $0) } }
      }
    }
  }

  func uploadRoom(relativePath: String, url: String) throws -> any Promise<Void> {
    try upload(try CaptureFiles.roomURL(forRecording: relativePath), to: url)
  }

  func uploadScanFile(relativePath: String, poses: Bool, url: String) throws -> any Promise<Void> {
    try upload(poses ? try CaptureFiles.posesURL(forRecording: relativePath) : try CaptureFiles.recordingURL(relativePath), to: url)
  }

  private func upload(_ file: URL, to url: String) throws -> any Promise<Void> {
    guard FileManager.default.fileExists(atPath: file.path) else { throw RuntimeError("The file to upload no longer exists") }
    guard let target = URL(string: url), target.scheme == "https" else { throw RuntimeError("Invalid upload address") }
    return .async {
      var request = URLRequest(url: target)
      request.httpMethod = "PUT"
      let (_, response) = try await URLSession.shared.upload(for: request, fromFile: file)
      guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
        throw RuntimeError("The upload was rejected")
      }
    }
  }

  func cameraPermission() throws -> String {
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: return "granted"
    case .notDetermined: return "undetermined"
    case .restricted: return "restricted"
    default: return "denied"
    }
  }

  func requestCameraPermission() throws -> any Promise<Bool> {
    .async { await AVCaptureDevice.requestAccess(for: .video) }
  }

  func openAppSettings() throws {
    guard let settings = URL(string: UIApplication.openSettingsURLString) else { return }
    DispatchQueue.main.async { UIApplication.shared.open(settings) }
  }

  func openUrl(url: String) throws {
    guard let target = URL(string: url), target.scheme == "https" else { throw RuntimeError("Invalid address") }
    DispatchQueue.main.async { UIApplication.shared.open(target) }
  }

  func openRecording(relativePath: String) throws {
    let url = try CaptureFiles.recordingURL(relativePath)
    guard FileManager.default.fileExists(atPath: url.path) else { throw RuntimeError("Recording no longer exists") }
    try showPreview(url)
  }

  func listPhotos() throws -> [String] {
    let directory = try CaptureFiles.directory()
    guard FileManager.default.fileExists(atPath: directory.path) else { return [] }
    return try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.creationDateKey])
      .filter { $0.pathExtension.lowercased() == "jpg" }
      .sorted { ((try? $0.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast) >
        ((try? $1.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast) }
      .map { $0.lastPathComponent }
  }

  func photoPath(name: String) throws -> String {
    guard !name.isEmpty, name == URL(fileURLWithPath: name).lastPathComponent else {
      throw RuntimeError("Invalid photo name")
    }
    let url = try CaptureFiles.directory().appendingPathComponent(name)
    guard FileManager.default.fileExists(atPath: url.path) else { throw RuntimeError("Photo no longer exists") }
    return url.path
  }

  func openPhoto(name: String) throws {
    let url = URL(fileURLWithPath: try photoPath(name: name))
    try showPreview(url)
  }

  private func showPreview(_ url: URL) throws {
    let presenter = try topPresenter(for: "Unable to show photo")
    let controller = PhotoPreviewController(url: url)
    previewController = controller
    presenter.present(controller, animated: true)
  }

  /// The topmost screen, to present over. Main queue only.
  private func topPresenter(for failure: String) throws -> UIViewController {
    guard let root = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .flatMap({ $0.windows }).first(where: { $0.isKeyWindow })?.rootViewController else {
      throw RuntimeError(failure)
    }
    var top = root
    while let next = top.presentedViewController { top = next }
    return top
  }

  /// Sends the pass's one terminal event to JS, then lets the next pass start. Main queue only.
  private func finishFloorPlanPass(id: String, outcome: String, message: String?) {
    floorPlanPass = nil
    let resumeCamera = floorPlanPassIsRoomOnly
    floorPlanPassIsRoomOnly = false
    let types = ["saved": "roomSaved", "skipped": "roomSkipped", "failed": "roomFailed"]
    var event: [String: Any] = ["type": types[outcome] ?? "roomFailed", "id": id]
    if let message { event["message"] = message }
    if let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) {
      do { try onFloorPlanEvent?.callSync(json) }
      catch { NSLog("Floor plan callback failed: %@", String(describing: error)) }
    }
    if resumeCamera { view.resumeCameraAfterRoomScan() }
  }
}

final class CameraPreview: UIView, AVCapturePhotoCaptureDelegate, AVCaptureFileOutputRecordingDelegate {
  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "splat-studio.camera")
  private let photoOutput = AVCapturePhotoOutput()
  private let movieOutput = AVCaptureMovieFileOutput()
  private let preview = AVCaptureVideoPreviewLayer()
  private var currentStatus = "Starting camera…"
  var onStatus: ((String) -> Void)? {
    didSet { onStatus?(currentStatus) }
  }
  var onRecordingEvent: ((String) -> Void)?
  private var configured = false // Accessed only on sessionQueue.
  private var active = false // Accessed only on the main thread.
  private var takingPhoto = false
  private var ready = false
  private var recordingId: String?
  private var recordingStartedAt: Date?
  private var recordingStoppedAt: Date?
  private var interrupted = false
  /// The last tracking state ARKit reported, sent at once to a new callback: native only reports changes, so a scan
  /// screen that mounts after ARKit settled would otherwise wait at "initializing". Main thread only.
  private var currentTracking = "initializing"
  var onTracking: ((String) -> Void)? {
    didSet { onTracking?(currentTracking) }
  }
  private var useUltraWide = false // Main thread only. Applies to the plain camera, not ARKit.
  private var scanMode = false // Main thread only. Scan mode previews and records through ARKit.
  private let recorder = ARScanRecorder()
  private var arView: ARSCNView?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    preview.session = session
    preview.videoGravity = .resizeAspectFill
    layer.addSublayer(preview)
    NotificationCenter.default.addObserver(self, selector: #selector(sessionInterrupted), name: AVCaptureSession.wasInterruptedNotification, object: session)
    NotificationCenter.default.addObserver(self, selector: #selector(appDidBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil)
    recorder.onReady = { [weak self] in
      guard let self, self.active, self.scanMode else { return }
      self.ready = true
      self.show("Ready to scan.")
    }
    recorder.onTracking = { [weak self] state in
      self?.currentTracking = state
      self?.onTracking?(state)
    }
    recorder.onSessionError = { [weak self] message in
      self?.ready = false
      self?.show(message)
    }
    recorder.onEvent = { [weak self] event in self?.handleARRecordingEvent(event) }
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }
  deinit { NotificationCenter.default.removeObserver(self) }

  @objc private func sessionInterrupted() {
    DispatchQueue.main.async { [weak self] in
      guard let self, self.recordingId != nil else { return }
      self.interrupted = true
      self.sessionQueue.async { [movieOutput = self.movieOutput] in if movieOutput.isRecording { movieOutput.stopRecording() } }
    }
  }

  @objc private func appDidBecomeActive() {
    guard active, !scanMode, recordingId == nil else { return }
    if AVCaptureDevice.authorizationStatus(for: .video) != .authorized {
      ready = false
      requestCamera()
    } else if !ready {
      requestCamera()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
    arView?.frame = bounds
    // The screen rotates with the phone (scans are best held sideways), so the plain camera's preview follows it.
    if let connection = preview.connection { Self.orient(connection, to: interfaceOrientation) }
  }

  private var interfaceOrientation: UIInterfaceOrientation {
    window?.windowScene?.interfaceOrientation ?? .portrait
  }

  /// Points a capture connection the way the screen faces, so the preview, photos and recordings come out upright.
  private static func orient(_ connection: AVCaptureConnection, to orientation: UIInterfaceOrientation) {
    if #available(iOS 17.0, *) {
      let angle: CGFloat
      switch orientation {
      case .landscapeRight: angle = 0
      case .landscapeLeft: angle = 180
      case .portraitUpsideDown: angle = 270
      default: angle = 90
      }
      if connection.isVideoRotationAngleSupported(angle) { connection.videoRotationAngle = angle }
    } else if connection.isVideoOrientationSupported {
      switch orientation {
      case .landscapeRight: connection.videoOrientation = .landscapeRight
      case .landscapeLeft: connection.videoOrientation = .landscapeLeft
      case .portraitUpsideDown: connection.videoOrientation = .portraitUpsideDown
      default: connection.videoOrientation = .portrait
      }
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    active = window != nil
    if active { startBackend() } else { stopBackend() }
  }

  func setScanMode(_ enabled: Bool) {
    guard enabled != scanMode else { return }
    if active { stopBackend() }
    scanMode = enabled
    if active { startBackend() }
  }

  static var ultraWideCamera: AVCaptureDevice? {
    AVCaptureDevice.default(.builtInUltraWideCamera, for: .video, position: .back)
  }

  /// The floor plan choice, remembered between launches. On until the owner turns it off. A preference only:
  /// RoomPlan runs later, in a pass the owner starts (or declines) after a walk.
  var floorPlanEnabled: Bool {
    (UserDefaults.standard.object(forKey: Self.floorPlanKey) as? Bool ?? true) && FloorPlan.available
  }
  nonisolated static let floorPlanKey = "floorPlanEnabled"

  func setFloorPlan(_ enabled: Bool) throws {
    guard recordingId == nil else { throw RuntimeError("Wait for the recording to finish before changing the floor plan") }
    if enabled, !FloorPlan.available { throw RuntimeError("Floor plans need iOS 17 and a LiDAR scanner") }
    UserDefaults.standard.set(enabled, forKey: Self.floorPlanKey)
  }

  /// The AR session the scan was walked in, which a floor-plan pass maps on.
  var arSession: ARSession { recorder.session }

  func floorPlanCanMap(_ relativePath: String) -> Bool { recorder.floorPlanCanMap(relativePath) }

  func checkFloorPlanCanMap(_ relativePath: String) throws {
    guard recordingId == nil else { throw RuntimeError("Wait for the recording to finish before mapping the floor plan") }
    guard floorPlanCanMap(relativePath) else {
      throw RuntimeError("This scan can only be mapped in the camera session that recorded it. Scan the room again to add a floor plan.")
    }
  }

  /// A room-only scan needs the plain camera's session released and no ARKit walk running.
  func checkRoomScanCanStart() throws {
    guard recordingId == nil, active, !scanMode, !takingPhoto else {
      throw RuntimeError("Start the room scan from the camera with nothing recording")
    }
  }

  /// Releases the plain camera so a room-only pass can use it. Synchronous, so the pass does not start before it is free.
  func releaseCameraForRoomScan() {
    sessionQueue.sync { [session] in if session.isRunning { session.stopRunning() } }
  }

  /// Starts the plain camera again after a room-only pass, when the screen is still the camera's Room choice.
  func resumeCameraAfterRoomScan() {
    guard active, !scanMode else { return }
    ready = false
    show("Starting camera…")
    requestCamera()
  }

  /// Chooses the lens the plain camera uses. ARKit can't be pointed at the ultra-wide camera, so scan mode ignores it.
  func setWideLens(_ enabled: Bool) throws {
    guard enabled != useUltraWide else { return }
    if enabled, Self.ultraWideCamera == nil { throw RuntimeError("This device has no ultra-wide camera") }
    guard recordingId == nil, !takingPhoto else { throw RuntimeError("Wait for the camera to finish before changing the lens") }
    useUltraWide = enabled
    if active, !scanMode {
      ready = false
      show("Starting camera…")
      requestCamera()
    }
  }

  private func startBackend() {
    show("Starting camera…")
    if scanMode {
      preview.isHidden = true
      currentTracking = "initializing"
      startAR()
    } else {
      arView?.isHidden = true
      preview.isHidden = false
      requestCamera()
    }
  }

  private func stopBackend() {
    ready = false
    if scanMode {
      recorder.pause()
      return
    }
    if recordingId != nil {
      interrupted = true
      sessionQueue.async { [movieOutput] in if movieOutput.isRecording { movieOutput.stopRecording() } }
    }
    sessionQueue.async { [session] in if session.isRunning { session.stopRunning() } }
  }

  private func startAR() {
    guard ARWorldTrackingConfiguration.isSupported else {
      show("Scanning needs a device that supports ARKit.")
      return
    }
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: runAR()
    case .notDetermined:
      AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
        DispatchQueue.main.async {
          guard let self, self.active, self.scanMode else { return }
          if granted { self.runAR() } else { self.show("Camera access denied. Enable it in Settings.") }
        }
      }
    default: show("Camera access denied. Enable it in Settings.")
    }
  }

  private func runAR() {
    if let arView {
      arView.isHidden = false
    } else {
      let view = ARSCNView(frame: bounds)
      view.session = recorder.session
      view.automaticallyUpdatesLighting = false
      view.preferredFramesPerSecond = 30
      view.antialiasingMode = .none
      view.isUserInteractionEnabled = false
      // No feature point dots: they were a debug overlay (SCNDebugOptions 1 << 30) that cluttered the scan screen, large in
      // portrait. Tracking does not depend on drawing them; the hints on the screen cover what they showed.
      insertSubview(view, at: 0)
      arView = view
    }
    // ARKit and AVCaptureSession can't share the camera: let the plain session release it first.
    sessionQueue.async { [weak self] in
      guard let self else { return }
      if self.session.isRunning { self.session.stopRunning() }
      DispatchQueue.main.async { [weak self] in
        guard let self, self.active, self.scanMode else { return }
        self.recorder.run()
      }
    }
  }

  private func handleARRecordingEvent(_ event: [String: Any]) {
    if event["type"] as? String == "started" {
      recordingStartedAt = Date()
    } else {
      recordingId = nil
      recordingStartedAt = nil
      recordingStoppedAt = nil
    }
    emitRecording(event)
  }

  private func recordingTransform() -> CGAffineTransform {
    // ARKit delivers frames in landscape-right orientation, so rotate the file to play upright.
    switch window?.windowScene?.interfaceOrientation {
    case .portraitUpsideDown: return CGAffineTransform(rotationAngle: -.pi / 2)
    case .landscapeRight: return .identity
    case .landscapeLeft: return CGAffineTransform(rotationAngle: .pi)
    default: return CGAffineTransform(rotationAngle: .pi / 2)
    }
  }

  private func requestCamera() {
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: startCamera()
    case .notDetermined:
      AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
        DispatchQueue.main.async {
          guard let self, self.active else { return }
          if granted { self.startCamera() } else { self.show("Camera access denied. Enable it in Settings.") }
        }
      }
    default: show("Camera access denied. Enable it in Settings.")
    }
  }

  private func startCamera() {
    let ultraWide = useUltraWide
    sessionQueue.async { [weak self] in
      guard let self else { return }
      do {
        guard let camera = (ultraWide ? Self.ultraWideCamera : nil)
          ?? AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) else {
          throw NSError(domain: "Camera", code: 1, userInfo: [NSLocalizedDescriptionKey: "No back camera available."])
        }
        if !self.configured {
          let input = try AVCaptureDeviceInput(device: camera)
          self.session.beginConfiguration()
          guard self.session.canAddInput(input), self.session.canAddOutput(self.photoOutput), self.session.canAddOutput(self.movieOutput) else {
            self.session.commitConfiguration()
            throw NSError(domain: "Camera", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unable to configure the camera."])
          }
          self.session.sessionPreset = .high
          self.session.addInput(input)
          self.session.addOutput(self.photoOutput)
          self.session.addOutput(self.movieOutput)
          self.session.commitConfiguration()
          self.configured = true
        } else if let current = self.session.inputs.compactMap({ $0 as? AVCaptureDeviceInput }).first,
          current.device.uniqueID != camera.uniqueID {
          let input = try AVCaptureDeviceInput(device: camera)
          self.session.beginConfiguration()
          self.session.removeInput(current)
          if self.session.canAddInput(input) {
            self.session.addInput(input)
          } else {
            self.session.addInput(current)
          }
          self.session.commitConfiguration()
        }
        // Stabilization crops and warps each frame differently, which hurts Structure-from-Motion.
        self.movieOutput.connection(with: .video)?.preferredVideoStabilizationMode = .off
      } catch {
        DispatchQueue.main.async { [weak self] in self?.show(error.localizedDescription) }
        return
      }
      if !self.session.isRunning { self.session.startRunning() }
      // Diagnostic for the 0.5x preview quality report: which camera and format the session actually runs.
      if let device = self.session.inputs.compactMap({ $0 as? AVCaptureDeviceInput }).first?.device {
        let size = CMVideoFormatDescriptionGetDimensions(device.activeFormat.formatDescription)
        NSLog("Camera format: %@ %dx%d, fps %.0f-%.0f, binned %@, focus %d, preset %@",
          device.localizedName, size.width, size.height,
          device.activeFormat.videoSupportedFrameRateRanges.first?.minFrameRate ?? 0,
          device.activeFormat.videoSupportedFrameRateRanges.first?.maxFrameRate ?? 0,
          device.activeFormat.isVideoBinned ? "yes" : "no", device.focusMode.rawValue, self.session.sessionPreset.rawValue)
      }
      DispatchQueue.main.async { [weak self] in
        guard let self, self.active else { return }
        self.ready = true
        self.show("Move around your subject and take photos.")
      }
    }
  }

  private func show(_ message: String) {
    currentStatus = message
    onStatus?(message)
  }

  func capture() {
    guard ready, !takingPhoto, active, !scanMode, recordingId == nil else { show("Camera is not ready for a photo."); return }
    takingPhoto = true
    show("Taking photo…")
    let orientation = interfaceOrientation
    sessionQueue.async { [photoOutput] in
      if let connection = photoOutput.connection(with: .video) { Self.orient(connection, to: orientation) }
      let settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg])
      photoOutput.capturePhoto(with: settings, delegate: self)
    }
  }

  func startRecording(id: String) throws {
    guard ready, active, !takingPhoto, recordingId == nil else { throw RuntimeError("Camera is not ready for recording") }
    guard id.range(of: "^[A-Za-z0-9-]+$", options: .regularExpression) != nil else { throw RuntimeError("Invalid scan identifier") }
    let url = try CaptureFiles.recordingURL("Scans/\(id).mov")
    let posesURL = try CaptureFiles.posesURL(forRecording: "Scans/\(id).mov")
    let roomURL = try CaptureFiles.roomURL(forRecording: "Scans/\(id).mov")
    let roomLogURL = try CaptureFiles.roomLogURL(forRecording: "Scans/\(id).mov")
    try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    guard !FileManager.default.fileExists(atPath: url.path) else { throw RuntimeError("Recording already exists") }
    recordingId = id
    recordingStartedAt = nil
    recordingStoppedAt = nil
    interrupted = false
    if scanMode {
      recorder.begin(id: id, url: url, posesURL: posesURL, roomURL: roomURL, roomLogURL: roomLogURL, transform: recordingTransform(), floorPlan: floorPlanEnabled)
      return
    }
    let orientation = interfaceOrientation
    let lensURL = try CaptureFiles.lensURL(forRecording: "Scans/\(id).mov")
    sessionQueue.async { [weak self] in
      guard let self else { return }
      // Fixed for the whole recording, like the ARKit path's file transform.
      if let connection = self.movieOutput.connection(with: .video) { Self.orient(connection, to: orientation) }
      if let device = self.session.inputs.compactMap({ $0 as? AVCaptureDeviceInput }).first?.device {
        Self.writeLens(of: device, to: lensURL)
      }
      self.movieOutput.startRecording(to: url, recordingDelegate: self)
    }
  }

  /// Saves the lens's field of view beside the recording so the cloud job can start COLMAP from the real focal
  /// length instead of a guess that suits only the 1x lens. A scan without the file still processes.
  private static func writeLens(of device: AVCaptureDevice, to url: URL) {
    let format = device.activeFormat
    // The video is what the cloud sees, so report the field of view after any distortion correction.
    let corrected = device.isGeometricDistortionCorrectionSupported && device.isGeometricDistortionCorrectionEnabled
    let fov = corrected ? format.geometricDistortionCorrectedVideoFieldOfView : format.videoFieldOfView
    guard fov > 0 else { return }
    let size = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
    let lens: [String: Any] = [
      "format": "splatstudio-lens-v1",
      "lens": device.deviceType == .builtInUltraWideCamera ? "ultraWide" : "wide",
      "horizontalFovDegrees": (Double(fov) * 100).rounded() / 100,
      "uncorrectedFovDegrees": (Double(format.videoFieldOfView) * 100).rounded() / 100,
      "distortionCorrected": corrected,
      "width": Int(size.width),
      "height": Int(size.height),
    ]
    guard let data = try? JSONSerialization.data(withJSONObject: lens) else { return }
    try? data.write(to: url, options: .atomic)
  }

  /// Refuses to delete the recording the camera is writing now; its files are still being filled.
  func checkNotRecording(relativePath: String) throws {
    if let recordingId, "Scans/\(recordingId).mov" == relativePath {
      throw RuntimeError("Recording is still in progress")
    }
  }

  func stopRecording() throws {
    guard recordingId != nil, recordingStartedAt != nil else { throw RuntimeError("Recording has not started") }
    recordingStoppedAt = Date()
    if scanMode {
      recorder.end()
      return
    }
    sessionQueue.async { [movieOutput] in if movieOutput.isRecording { movieOutput.stopRecording() } }
  }

  private func emitRecording(_ event: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) else { return }
    onRecordingEvent?(json)
  }

  func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) {
    DispatchQueue.main.async { [weak self] in
      guard let self, let id = self.recordingId else { return }
      self.recordingStartedAt = Date()
      self.emitRecording(["type": "started", "id": id])
      if self.interrupted { self.sessionQueue.async { [movieOutput = self.movieOutput] in if movieOutput.isRecording { movieOutput.stopRecording() } } }
    }
  }

  func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
    DispatchQueue.main.async { [weak self] in
      guard let self, let id = self.recordingId else { return }
      let elapsed = self.recordingStartedAt.map { (self.recordingStoppedAt ?? Date()).timeIntervalSince($0) } ?? 0
      let wasInterrupted = self.interrupted
      self.recordingId = nil
      self.recordingStartedAt = nil
      self.recordingStoppedAt = nil
      if wasInterrupted {
        self.emitRecording(["type": "interrupted", "id": id, "message": "Recording interrupted."])
      } else if let error {
        self.emitRecording(["type": "failed", "id": id, "message": error.localizedDescription])
      } else if elapsed <= 0 || !FileManager.default.fileExists(atPath: outputFileURL.path) {
        self.emitRecording(["type": "failed", "id": id, "message": "Recording could not be saved."])
      } else {
        self.emitRecording(["type": "finished", "id": id, "duration": elapsed])
      }
    }
  }

  func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
    let message: String
    do {
      if let error { throw error }
      guard let data = photo.fileDataRepresentation() else {
        throw NSError(domain: "Camera", code: 3, userInfo: [NSLocalizedDescriptionKey: "Could not read the captured photo."])
      }
      let directory = try CaptureFiles.directory()
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      try data.write(to: directory.appendingPathComponent("\(UUID().uuidString).jpg"), options: .atomic)
      message = "Photo saved in this app. Take another!"
    } catch { message = "Couldn't save photo: \(error.localizedDescription)" }
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.takingPhoto = false
      self.show(message)
    }
  }
}
