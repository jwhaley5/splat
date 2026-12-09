internal import ARKit
internal import AVFoundation
internal import CoreMedia
internal import CoreVideo
internal import Foundation
internal import simd

/// Owns an ARKit world-tracking session and records its camera frames to a silent `.mov`,
/// writing one pose line per recorded frame to a `.poses.jsonl` file beside it.
///
/// ARKit owns the camera, so recording can't use `AVCaptureMovieFileOutput`. Frames arrive on `queue`;
/// every piece of recording state is touched only there. Callbacks are delivered on the main queue.
final class ARScanRecorder: NSObject, ARSessionDelegate {
  let session = ARSession()

  var onReady: (() -> Void)?
  var onTracking: ((String) -> Void)?
  var onEvent: (([String: Any]) -> Void)?
  var onSessionError: ((String) -> Void)?

  // Keep 30 of ARKit's 60 frames per second: plenty of overlap for reconstruction, half the heat and file size.
  private static let minFrameInterval = 0.030
  private static let timescale: CMTimeScale = 10_000

  private final class Recording {
    let id: String
    let url: URL
    let posesURL: URL
    /// RoomPlan's room and log for this recording, removed if it is interrupted or discarded.
    let roomURL: URL
    let roomLogURL: URL
    let transform: CGAffineTransform
    var writer: AVAssetWriter?
    var input: AVAssetWriterInput?
    var adaptor: AVAssetWriterInputPixelBufferAdaptor?
    var poses: FileHandle?
    var firstTimestamp: TimeInterval?
    var lastTimestamp: TimeInterval = -1
    var duration: TimeInterval = 0
    var frames = 0
    /// Whether the floor plan was on when the walk began: the scan screen offers a floor-plan pass for it after Stop.
    var floorPlan = false
    /// The video file is being set up on `writerQueue`; frames before it is ready are skipped.
    var preparing = false

    init(id: String, url: URL, posesURL: URL, roomURL: URL, roomLogURL: URL, transform: CGAffineTransform) {
      self.id = id
      self.url = url
      self.posesURL = posesURL
      self.roomURL = roomURL
      self.roomLogURL = roomLogURL
      self.transform = transform
    }
  }

  private enum Outcome {
    case finished
    case failed(String)
    case interrupted(String)
  }

  // Real-time camera work: at default priority a busy phone starves this queue, frames wait in line behind it, and
  // ARKit reports them as retained and throttles tracking.
  private let queue = DispatchQueue(label: "com.example.splatstudio.ar-scan", qos: .userInteractive)
  /// Sets up each video file, which takes a noticeable moment (encoder start-up), away from the frame queue.
  private let writerQueue = DispatchQueue(label: "com.example.splatstudio.ar-writer", qos: .userInitiated)
  /// The camera image's size and pixel format, learned from preview frames so a file can be prepared at once.
  private var cameraFormat: (width: Int, height: Int, format: OSType)?
  private var recording: Recording?
  /// Whether the session is running. Main queue only.
  private var running = false
  /// Counts each fresh AR world (`run()`). A floor-plan pass only maps a scan whose world is still the current one.
  /// Main queue only.
  private var generation = 0
  /// The generation each recent scan was walked in, keyed by its relative path. Main queue only.
  private var scanGenerations: [(path: String, generation: Int)] = []
  private static let rememberedScans = 8
  private var sawFrame = false
  private var lastTracking = ""
  // Capture quality, on `queue`. See `quality(for:)`.
  private var lastFrame: (time: TimeInterval, orientation: simd_quatf)?
  private var smoothedBlur: Double = 0
  private var heldHint = "normal"
  private var heldSince: TimeInterval = 0

  func run() {
    let configuration = ARWorldTrackingConfiguration()
    configuration.worldAlignment = .gravity
    configuration.isAutoFocusEnabled = true
    // Cheap, and the hint "too dark" needs it.
    configuration.isLightEstimationEnabled = true
    session.delegate = self
    session.delegateQueue = queue
    queue.async { [self] in
      sawFrame = false
      lastTracking = ""
      lastFrame = nil
      smoothedBlur = 0
      heldHint = "normal"
    }
    session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
    DispatchQueue.main.async { [self] in
      running = true
      generation += 1
    }
  }

  /// Stops the session. A recording in progress is finalized and reported as interrupted.
  func pause() {
    DispatchQueue.main.async { [self] in running = false }
    session.pause()
    queue.async { [self] in
      if let recording { finish(recording, .interrupted("Recording interrupted.")) }
    }
  }

  /// Whether a scan can still be mapped: it was walked in the AR world that is still the current one. Safe from any queue.
  func floorPlanCanMap(_ relativePath: String) -> Bool {
    onMainQueue { scanGenerations.contains { $0.path == relativePath && $0.generation == generation } }
  }

  func begin(id: String, url: URL, posesURL: URL, roomURL: URL, roomLogURL: URL, transform: CGAffineTransform, floorPlan: Bool) {
    let path = "Scans/\(id).mov"
    DispatchQueue.main.async { [self] in
      scanGenerations.append((path: path, generation: generation))
      if scanGenerations.count > Self.rememberedScans { scanGenerations.removeFirst() }
      FloorPlan.note("walk starts (floor plan \(floorPlan ? "on, mapped after Stop" : "off")); RoomPlan is not running; AR configuration \(FloorPlan.describe(session.configuration))")
    }
    queue.async { [self] in
      guard recording == nil else { return }
      let started = Recording(id: id, url: url, posesURL: posesURL, roomURL: roomURL, roomLogURL: roomLogURL, transform: transform)
      started.floorPlan = floorPlan
      recording = started
      prepare(started)
    }
  }

  func end() {
    DispatchQueue.main.async { [self] in
      FloorPlan.note("walk ends; AR configuration \(FloorPlan.describe(session.configuration))")
    }
    queue.async { [self] in
      if let recording { finish(recording, .finished) }
    }
  }

  // MARK: ARSessionDelegate (runs on `queue`)

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    if !sawFrame {
      sawFrame = true
      DispatchQueue.main.async { [weak self] in self?.onReady?() }
    }
    if cameraFormat == nil {
      let image = frame.capturedImage
      cameraFormat = (CVPixelBufferGetWidth(image), CVPixelBufferGetHeight(image), CVPixelBufferGetPixelFormatType(image))
    }
    let tracking = Self.describe(frame.camera.trackingState)
    let quality = quality(for: frame)
    // ARKit's own tracking problems come first; otherwise the capture-quality hint, if any.
    let hint = tracking == "normal" ? quality.hint : tracking
    if hint != lastTracking {
      lastTracking = hint
      DispatchQueue.main.async { [weak self] in self?.onTracking?(hint) }
    }
    guard let recording else { return }
    append(frame, tracking: tracking, quality: quality, to: recording)
  }

  func session(_ session: ARSession, didFailWithError error: Error) {
    DispatchQueue.main.async { [self] in generation += 1 }
    if let recording {
      finish(recording, .failed(error.localizedDescription))
    } else {
      let message = (error as? ARError)?.code == .cameraUnauthorized
        ? "Camera access denied. Enable it in Settings." : error.localizedDescription
      DispatchQueue.main.async { [weak self] in self?.onSessionError?(message) }
    }
  }

  func sessionWasInterrupted(_ session: ARSession) {
    // The world may relocalize when the interruption ends, so a scan walked before it can no longer be mapped.
    DispatchQueue.main.async { [self] in generation += 1 }
    if let recording { finish(recording, .interrupted("Recording interrupted.")) }
  }

  // MARK: Recording (runs on `queue`)

  private func append(_ frame: ARFrame, tracking: String, quality: Quality, to recording: Recording) {
    do {
      // Until the file is ready (a moment after Record), frames are skipped rather than holding up ARKit.
      if recording.writer == nil {
        prepare(recording)
        return
      }
      guard let input = recording.input, let adaptor = recording.adaptor, let writer = recording.writer else { return }
      let first = recording.firstTimestamp ?? frame.timestamp
      if recording.firstTimestamp != nil, frame.timestamp - recording.lastTimestamp < Self.minFrameInterval { return }
      guard input.isReadyForMoreMediaData else { return }
      let seconds = frame.timestamp - first
      let time = CMTime(seconds: seconds, preferredTimescale: Self.timescale)
      // The encoder keeps a buffer for several frames while it compresses. Handing it ARKit's own buffer makes ARKit
      // run short ("delegate is retaining ARFrames") and throttle tracking, so it gets a copy from its own pool.
      guard let pool = adaptor.pixelBufferPool, let copy = Self.copy(frame.capturedImage, from: pool) else { return }
      guard adaptor.append(copy, withPresentationTime: time) else {
        throw writer.error ?? NSError(domain: "Camera", code: 6, userInfo: [NSLocalizedDescriptionKey: "Could not write a video frame."])
      }
      if recording.firstTimestamp == nil {
        recording.firstTimestamp = frame.timestamp
        DispatchQueue.main.async { [weak self] in self?.onEvent?(["type": "started", "id": recording.id]) }
      }
      recording.lastTimestamp = frame.timestamp
      recording.duration = seconds
      try writePose(frame, tracking: tracking, quality: quality, index: recording.frames, seconds: seconds, to: recording)
      recording.frames += 1
    } catch {
      finish(recording, .failed(error.localizedDescription))
    }
  }

  /// Copies a camera frame, plane by plane, into a buffer from `pool`, keeping its colour attachments.
  private static func copy(_ source: CVPixelBuffer, from pool: CVPixelBufferPool) -> CVPixelBuffer? {
    var made: CVPixelBuffer?
    guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &made) == kCVReturnSuccess, let target = made else { return nil }
    CVPixelBufferLockBaseAddress(source, .readOnly)
    CVPixelBufferLockBaseAddress(target, [])
    defer {
      CVPixelBufferUnlockBaseAddress(target, [])
      CVPixelBufferUnlockBaseAddress(source, .readOnly)
    }
    let planes = CVPixelBufferGetPlaneCount(source)
    guard planes == CVPixelBufferGetPlaneCount(target) else { return nil }
    for plane in 0..<max(planes, 1) {
      let planar = planes > 0
      guard
        let from = planar ? CVPixelBufferGetBaseAddressOfPlane(source, plane) : CVPixelBufferGetBaseAddress(source),
        let to = planar ? CVPixelBufferGetBaseAddressOfPlane(target, plane) : CVPixelBufferGetBaseAddress(target)
      else { return nil }
      let fromRow = planar ? CVPixelBufferGetBytesPerRowOfPlane(source, plane) : CVPixelBufferGetBytesPerRow(source)
      let toRow = planar ? CVPixelBufferGetBytesPerRowOfPlane(target, plane) : CVPixelBufferGetBytesPerRow(target)
      let rows = planar ? CVPixelBufferGetHeightOfPlane(source, plane) : CVPixelBufferGetHeight(source)
      for row in 0..<rows {
        memcpy(to.advanced(by: row * toRow), from.advanced(by: row * fromRow), min(fromRow, toRow))
      }
    }
    CVBufferPropagateAttachments(source, target)
    return target
  }

  /// Starts setting up the recording's files on `writerQueue`, once, as soon as the camera format is known. Runs on
  /// `queue`; the result is installed back on `queue` unless the recording has ended meanwhile.
  private func prepare(_ recording: Recording) {
    guard recording.writer == nil, !recording.preparing, let format = cameraFormat else { return }
    recording.preparing = true
    writerQueue.async { [weak self] in
      let result = Result { try Self.makeWriter(for: recording, width: format.width, height: format.height, format: format.format) }
      self?.queue.async { [weak self] in
        guard let self else { return }
        switch result {
        case .success(let made):
          guard self.recording === recording else {
            // The recording ended while its files were being set up; leave nothing behind.
            made.writer.cancelWriting()
            try? made.poses.close()
            try? FileManager.default.removeItem(at: recording.url)
            try? FileManager.default.removeItem(at: recording.posesURL)
            return
          }
          recording.writer = made.writer
          recording.input = made.input
          recording.adaptor = made.adaptor
          recording.poses = made.poses
        case .failure(let error):
          self.finish(recording, .failed(error.localizedDescription))
        }
      }
    }
  }

  private struct Writer {
    let writer: AVAssetWriter
    let input: AVAssetWriterInput
    let adaptor: AVAssetWriterInputPixelBufferAdaptor
    let poses: FileHandle
  }

  /// Creates the video and pose files and starts the encoder. Reads only the recording's fixed fields, so it can run
  /// off the frame queue.
  private static func makeWriter(for recording: Recording, width: Int, height: Int, format: OSType) throws -> Writer {
    let writer = try AVAssetWriter(outputURL: recording.url, fileType: .mov)
    let settings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: width,
      AVVideoHeightKey: height,
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: Int(Double(width * height) * 30 * 0.12),
        AVVideoExpectedSourceFrameRateKey: 30,
        AVVideoMaxKeyFrameIntervalKey: 30,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      ],
    ]
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
    input.expectsMediaDataInRealTime = true
    input.transform = recording.transform
    guard writer.canAdd(input) else {
      throw NSError(domain: "Camera", code: 5, userInfo: [NSLocalizedDescriptionKey: "Unable to configure the video file."])
    }
    writer.add(input)
    // A pool of buffers in ARKit's format, so each frame can be copied and ARKit's buffer released at once.
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: format,
      kCVPixelBufferWidthKey as String: width,
      kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any](),
    ])
    guard writer.startWriting() else {
      throw writer.error ?? NSError(domain: "Camera", code: 5, userInfo: [NSLocalizedDescriptionKey: "Unable to start the video file."])
    }
    writer.startSession(atSourceTime: .zero)

    guard FileManager.default.createFile(atPath: recording.posesURL.path, contents: nil) else {
      writer.cancelWriting()
      throw NSError(domain: "Camera", code: 5, userInfo: [NSLocalizedDescriptionKey: "Unable to create the pose file."])
    }
    let poses = try FileHandle(forWritingTo: recording.posesURL)
    let header = "{\"format\":\"splatstudio-arkit-poses-v1\",\"video\":\"\(recording.id).mov\",\"width\":\(width),\"height\":\(height),"
      + "\"imageOrientation\":\"landscapeRight\",\"transform\":\"ARKit camera-to-world, column-major, +Y up, camera looks down -Z\"}\n"
    try poses.write(contentsOf: Data(header.utf8))

    return Writer(writer: writer, input: input, adaptor: adaptor, poses: poses)
  }

  private func writePose(
    _ frame: ARFrame, tracking: String, quality: Quality, index: Int, seconds: TimeInterval, to recording: Recording
  ) throws {
    let m = frame.camera.transform
    let k = frame.camera.intrinsics
    var values: [String] = []
    for column in 0..<4 { for row in 0..<4 { values.append(String(format: "%.6f", m[column][row])) } }
    let line = "{\"i\":\(index),\"t\":\(String(format: "%.4f", seconds)),\"fx\":\(String(format: "%.3f", k[0][0])),"
      + "\"fy\":\(String(format: "%.3f", k[1][1])),\"cx\":\(String(format: "%.3f", k[2][0])),\"cy\":\(String(format: "%.3f", k[2][1])),"
      + "\"tracking\":\"\(tracking)\",\"blur_px\":\(String(format: "%.2f", quality.blurPixels)),"
      + "\"exposure_s\":\(String(format: "%.5f", quality.exposure)),"
      + "\"ambient_lm\":\(quality.ambientLumens.map { String(format: "%.0f", $0) } ?? "null"),"
      + "\"matrix\":[\(values.joined(separator: ","))]}\n"
    try recording.poses?.write(contentsOf: Data(line.utf8))
  }

  private func finish(_ recording: Recording, _ outcome: Outcome) {
    guard self.recording === recording else { return }
    self.recording = nil
    try? recording.poses?.close()
    recording.poses = nil

    func emit(_ event: [String: Any]) {
      DispatchQueue.main.async { [weak self] in self?.onEvent?(event) }
    }
    func discardRoom() {
      DispatchQueue.main.async { FloorPlan.discardRoom(recording.roomURL, log: recording.roomLogURL) }
    }
    func discard() {
      try? FileManager.default.removeItem(at: recording.url)
      try? FileManager.default.removeItem(at: recording.posesURL)
      discardRoom()
    }
    // Only a finished recording is uploaded, so an interrupted or failed one keeps no room.
    switch outcome {
    case .finished: break
    case .failed, .interrupted: discardRoom()
    }

    guard let writer = recording.writer, let input = recording.input, recording.frames > 0 else {
      recording.writer?.cancelWriting()
      discard()
      switch outcome {
      case .interrupted(let message): emit(["type": "interrupted", "id": recording.id, "message": message])
      case .failed(let message): emit(["type": "failed", "id": recording.id, "message": message])
      case .finished: emit(["type": "failed", "id": recording.id, "message": "Recording could not be saved."])
      }
      return
    }

    input.markAsFinished()
    let duration = recording.duration
    if recording.floorPlan {
      FloorPlan.note(String(format: "recording finished: %d frames over %.1f s (%.1f fps written)", recording.frames, duration, duration > 0 ? Double(recording.frames) / duration : 0))
    }
    writer.finishWriting {
      if writer.status == .failed {
        discardRoom()
        emit(["type": "failed", "id": recording.id, "message": writer.error?.localizedDescription ?? "Recording could not be saved."])
        return
      }
      switch outcome {
      case .finished: emit(["type": "finished", "id": recording.id, "duration": duration, "floorPlanRequested": recording.floorPlan])
      case .interrupted(let message): emit(["type": "interrupted", "id": recording.id, "message": message])
      case .failed(let message): emit(["type": "failed", "id": recording.id, "message": message])
      }
    }
  }

  struct Quality {
    var hint: String
    var blurPixels: Double
    var exposure: TimeInterval
    var ambientLumens: Double?
  }

  /// Blur at the camera's own resolution: how far the picture smears while the shutter is open, from how fast the
  /// camera turns, the exposure time and the focal length in pixels. Structure-from-motion needs only a few pixels at
  /// most; a dim room lengthens the exposure, so the same turn smears far more. Hints are held for at least 0.7 s so
  /// they do not flicker.
  private func quality(for frame: ARFrame) -> Quality {
    let orientation = simd_quatf(frame.camera.transform)
    let exposure = frame.camera.exposureDuration
    var blur = 0.0
    if let last = lastFrame, frame.timestamp > last.time {
      let turn = Double(simd_quatf(vector: (orientation * last.orientation.inverse).vector).angle)
      let angle = min(turn, 2 * .pi - turn)
      let rate = angle / (frame.timestamp - last.time)
      blur = rate * exposure * Double(frame.camera.intrinsics[0][0])
    }
    lastFrame = (frame.timestamp, orientation)
    smoothedBlur += (blur - smoothedBlur) * 0.2
    let ambient = frame.lightEstimate.map { Double($0.ambientIntensity) }
    let dark = (ambient.map { $0 < 250 } ?? false) || exposure >= 1.0 / 35
    let wanted = smoothedBlur > 4 ? "blurry" : dark ? "tooDark" : "normal"
    if wanted != heldHint, frame.timestamp - heldSince >= 0.7 {
      heldHint = wanted
      heldSince = frame.timestamp
    }
    return Quality(hint: heldHint, blurPixels: blur, exposure: exposure, ambientLumens: ambient)
  }

  private static func describe(_ state: ARCamera.TrackingState) -> String {
    switch state {
    case .normal: return "normal"
    case .notAvailable: return "notAvailable"
    case .limited(let reason):
      switch reason {
      case .initializing: return "initializing"
      case .excessiveMotion: return "excessiveMotion"
      case .insufficientFeatures: return "insufficientFeatures"
      case .relocalizing: return "relocalizing"
      @unknown default: return "notAvailable"
      }
    }
  }
}
