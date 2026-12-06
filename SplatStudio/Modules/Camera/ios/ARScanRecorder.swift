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
    let transform: CGAffineTransform
    var writer: AVAssetWriter?
    var input: AVAssetWriterInput?
    var adaptor: AVAssetWriterInputPixelBufferAdaptor?
    var poses: FileHandle?
    var firstTimestamp: TimeInterval?
    var lastTimestamp: TimeInterval = -1
    var duration: TimeInterval = 0
    var frames = 0

    init(id: String, url: URL, posesURL: URL, transform: CGAffineTransform) {
      self.id = id
      self.url = url
      self.posesURL = posesURL
      self.transform = transform
    }
  }

  private enum Outcome {
    case finished
    case failed(String)
    case interrupted(String)
  }

  private let queue = DispatchQueue(label: "com.example.splatstudio.ar-scan")
  private var recording: Recording?
  private var sawFrame = false
  private var lastTracking = ""

  func run() {
    let configuration = ARWorldTrackingConfiguration()
    configuration.worldAlignment = .gravity
    configuration.isAutoFocusEnabled = true
    configuration.isLightEstimationEnabled = false
    session.delegate = self
    session.delegateQueue = queue
    queue.async { [self] in
      sawFrame = false
      lastTracking = ""
    }
    session.run(configuration, options: [.resetTracking, .removeExistingAnchors])
  }

  /// Stops the session. A recording in progress is finalized and reported as interrupted.
  func pause() {
    session.pause()
    queue.async { [self] in
      if let recording { finish(recording, .interrupted("Recording interrupted.")) }
    }
  }

  func begin(id: String, url: URL, posesURL: URL, transform: CGAffineTransform) {
    queue.async { [self] in
      guard recording == nil else { return }
      recording = Recording(id: id, url: url, posesURL: posesURL, transform: transform)
    }
  }

  func end() {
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
    let tracking = Self.describe(frame.camera.trackingState)
    if tracking != lastTracking {
      lastTracking = tracking
      DispatchQueue.main.async { [weak self] in self?.onTracking?(tracking) }
    }
    guard let recording else { return }
    append(frame, tracking: tracking, to: recording)
  }

  func session(_ session: ARSession, didFailWithError error: Error) {
    if let recording {
      finish(recording, .failed(error.localizedDescription))
    } else {
      let message = (error as? ARError)?.code == .cameraUnauthorized
        ? "Camera access denied. Enable it in Settings." : error.localizedDescription
      DispatchQueue.main.async { [weak self] in self?.onSessionError?(message) }
    }
  }

  func sessionWasInterrupted(_ session: ARSession) {
    if let recording { finish(recording, .interrupted("Recording interrupted.")) }
  }

  // MARK: Recording (runs on `queue`)

  private func append(_ frame: ARFrame, tracking: String, to recording: Recording) {
    do {
      if recording.writer == nil { try open(recording, with: frame.capturedImage) }
      guard let input = recording.input, let adaptor = recording.adaptor, let writer = recording.writer else { return }
      let first = recording.firstTimestamp ?? frame.timestamp
      if recording.firstTimestamp != nil, frame.timestamp - recording.lastTimestamp < Self.minFrameInterval { return }
      guard input.isReadyForMoreMediaData else { return }
      let seconds = frame.timestamp - first
      let time = CMTime(seconds: seconds, preferredTimescale: Self.timescale)
      guard adaptor.append(frame.capturedImage, withPresentationTime: time) else {
        throw writer.error ?? NSError(domain: "Camera", code: 6, userInfo: [NSLocalizedDescriptionKey: "Could not write a video frame."])
      }
      if recording.firstTimestamp == nil {
        recording.firstTimestamp = frame.timestamp
        DispatchQueue.main.async { [weak self] in self?.onEvent?(["type": "started", "id": recording.id]) }
      }
      recording.lastTimestamp = frame.timestamp
      recording.duration = seconds
      try writePose(frame, tracking: tracking, index: recording.frames, seconds: seconds, to: recording)
      recording.frames += 1
    } catch {
      finish(recording, .failed(error.localizedDescription))
    }
  }

  private func open(_ recording: Recording, with buffer: CVPixelBuffer) throws {
    let width = CVPixelBufferGetWidth(buffer)
    let height = CVPixelBufferGetHeight(buffer)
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
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)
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

    recording.writer = writer
    recording.input = input
    recording.adaptor = adaptor
    recording.poses = poses
  }

  private func writePose(_ frame: ARFrame, tracking: String, index: Int, seconds: TimeInterval, to recording: Recording) throws {
    let m = frame.camera.transform
    let k = frame.camera.intrinsics
    var values: [String] = []
    for column in 0..<4 { for row in 0..<4 { values.append(String(format: "%.6f", m[column][row])) } }
    let line = "{\"i\":\(index),\"t\":\(String(format: "%.4f", seconds)),\"fx\":\(String(format: "%.3f", k[0][0])),"
      + "\"fy\":\(String(format: "%.3f", k[1][1])),\"cx\":\(String(format: "%.3f", k[2][0])),\"cy\":\(String(format: "%.3f", k[2][1])),"
      + "\"tracking\":\"\(tracking)\",\"matrix\":[\(values.joined(separator: ","))]}\n"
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
    func discard() {
      try? FileManager.default.removeItem(at: recording.url)
      try? FileManager.default.removeItem(at: recording.posesURL)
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
    writer.finishWriting {
      if writer.status == .failed {
        emit(["type": "failed", "id": recording.id, "message": writer.error?.localizedDescription ?? "Recording could not be saved."])
        return
      }
      switch outcome {
      case .finished: emit(["type": "finished", "id": recording.id, "duration": duration])
      case .interrupted(let message): emit(["type": "interrupted", "id": recording.id, "message": message])
      case .failed(let message): emit(["type": "failed", "id": recording.id, "message": message])
      }
    }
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
