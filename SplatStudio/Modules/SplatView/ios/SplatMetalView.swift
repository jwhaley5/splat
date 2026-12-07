internal import Foundation
internal import MetalKit
internal import UIKit

/// Shows a Gaussian splat and lets the user orbit, zoom and pan around it.
///
/// The view downloads a splat once and keeps it in the Caches directory, then parses it off the main thread. It
/// draws only when the camera or the sort order changes, so it costs nothing while idle.
final class SplatMetalView: MTKView, MTKViewDelegate, UIGestureRecognizerDelegate, URLSessionDownloadDelegate {
  var onState: ((String) -> Void)?

  private var renderer: SplatRenderer?
  private var commandQueue: MTLCommandQueue?
  private let inFlight = DispatchSemaphore(value: 2)
  private var loadToken = 0
  private var session: URLSession?
  private var download: (task: URLSessionDownloadTask, destination: URL, key: String, token: Int)?
  private var attached = false
  private var startupError: String?

  init() {
    super.init(frame: .zero, device: MTLCreateSystemDefaultDevice())
    colorPixelFormat = .bgra8Unorm
    clearColor = MTLClearColor(red: 7.0 / 255, green: 13.0 / 255, blue: 38.0 / 255, alpha: 1)
    isPaused = true
    enableSetNeedsDisplay = true
    framebufferOnly = true
    isMultipleTouchEnabled = true
    delegate = self
    guard let device else {
      startupError = SplatRendererError.noGPU.localizedDescription
      return
    }
    commandQueue = device.makeCommandQueue()
    do {
      let renderer = try SplatRenderer(device: device, pixelFormat: colorPixelFormat)
      renderer.onOrderChanged = { [weak self] in self?.setNeedsDisplay() }
      self.renderer = renderer
    } catch {
      startupError = error.localizedDescription
    }
    addGestures()
  }

  required init(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  deinit { session?.invalidateAndCancel() }

  // MARK: Loading

  func load(url: URL, cacheKey: String) {
    loadToken += 1
    let token = loadToken
    download?.task.cancel()
    download = nil
    if let startupError {
      emit(["type": "failed", "message": startupError])
      return
    }
    guard let destination = Self.cacheFile(for: cacheKey) else {
      emit(["type": "failed", "message": "Invalid splat name."])
      return
    }
    if FileManager.default.fileExists(atPath: destination.path) {
      parse(destination, token: token)
      return
    }
    emit(["type": "downloading", "progress": 0.0])
    let session = self.session ?? URLSession(configuration: .default, delegate: self, delegateQueue: .main)
    self.session = session
    let task = session.downloadTask(with: url)
    download = (task, destination, cacheKey, token)
    task.resume()
  }

  func resetCamera() {
    renderer?.camera.reset()
    renderer?.updateOrder()
    setNeedsDisplay()
  }

  /// Copies the stored splat to a temporary file named after the scan and offers it through the share sheet.
  func share(cacheKey: String, name: String) throws {
    guard let source = Self.cacheFile(for: cacheKey), FileManager.default.fileExists(atPath: source.path) else {
      throw NSError(domain: "SplatView", code: 1, userInfo: [NSLocalizedDescriptionKey: "The splat is not saved on this device yet."])
    }
    let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: " -_()"))
    let cleaned = String(name.unicodeScalars.map { allowed.contains($0) ? Character($0) : "-" })
      .trimmingCharacters(in: .whitespaces)
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("SplatShare", isDirectory: true)
    // A share sheet or AirDrop may still be reading an earlier file, so each share gets its own folder and only
    // folders over an hour old are removed.
    if let old = try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: [.creationDateKey]) {
      for entry in old where Date().timeIntervalSince((try? entry.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? .distantPast) > 3600 {
        try? FileManager.default.removeItem(at: entry)
      }
    }
    let folder = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let copy = folder.appendingPathComponent("\(cleaned.isEmpty ? "splat" : String(cleaned.prefix(80))).ply")
    do { try FileManager.default.linkItem(at: source, to: copy) } catch { try FileManager.default.copyItem(at: source, to: copy) }

    guard let root = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .flatMap({ $0.windows }).first(where: { $0.isKeyWindow })?.rootViewController
    else { throw NSError(domain: "SplatView", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unable to show the share sheet."]) }
    var presenter = root
    while let next = presenter.presentedViewController { presenter = next }
    let sheet = UIActivityViewController(activityItems: [copy], applicationActivities: nil)
    sheet.popoverPresentationController?.sourceView = self
    sheet.popoverPresentationController?.sourceRect = CGRect(x: bounds.midX, y: bounds.maxY - 40, width: 1, height: 1)
    presenter.present(sheet, animated: true)
  }

  private func parse(_ file: URL, token: Int) {
    emit(["type": "loading"])
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let result = Result { try SplatCloud.load(from: file) }
      DispatchQueue.main.async {
        guard let self, token == self.loadToken, let renderer = self.renderer else { return }
        switch result {
        case .success(let cloud):
          do {
            try renderer.setCloud(cloud)
            self.emit(["type": "ready", "gaussians": cloud.splats.count])
            self.setNeedsDisplay()
          } catch {
            self.emit(["type": "failed", "message": error.localizedDescription])
          }
        case .failure(let error):
          try? FileManager.default.removeItem(at: file)
          self.emit(["type": "failed", "message": error.localizedDescription])
        }
      }
    }
  }

  private static func cacheDirectory() throws -> URL {
    try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("Splats", isDirectory: true)
  }

  private static func cacheFile(for key: String) -> URL? {
    guard !key.isEmpty, key.count <= 120, key.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "-_.".contains($0)) }),
      !key.hasPrefix("."), let directory = try? cacheDirectory()
    else { return nil }
    return directory.appendingPathComponent("\(key).ply")
  }

  /// A scan's older splats (drafts, earlier runs) share the part of the key before the first underscore.
  private static func removeOlderSplats(keeping file: URL, key: String) {
    guard let scan = key.split(separator: "_").first, let directory = try? cacheDirectory(),
      let names = try? FileManager.default.contentsOfDirectory(atPath: directory.path)
    else { return }
    for name in names where name.hasPrefix("\(scan)_") && name != file.lastPathComponent {
      try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
    }
  }

  private func emit(_ event: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) else { return }
    // Never call into JavaScript while JavaScript is still inside the call that led here.
    DispatchQueue.main.async { [weak self] in self?.onState?(json) }
  }

  // MARK: Download

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
    guard let current = download, current.task == downloadTask, totalBytesExpectedToWrite > 0 else { return }
    emit(["type": "downloading", "progress": Double(totalBytesWritten) / Double(totalBytesExpectedToWrite)])
  }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    guard let current = download, current.task == downloadTask else { return }
    download = nil
    guard let status = (downloadTask.response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
      emit(["type": "failed", "message": "The splat could not be downloaded. The link may have expired."])
      return
    }
    do {
      try FileManager.default.createDirectory(at: current.destination.deletingLastPathComponent(), withIntermediateDirectories: true)
      try? FileManager.default.removeItem(at: current.destination)
      try FileManager.default.moveItem(at: location, to: current.destination)
    } catch {
      emit(["type": "failed", "message": "The splat could not be saved: \(error.localizedDescription)"])
      return
    }
    Self.removeOlderSplats(keeping: current.destination, key: current.key)
    parse(current.destination, token: current.token)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let error, let current = download, current.task == task else { return }
    download = nil
    if (error as? URLError)?.code == .cancelled { return }
    emit(["type": "failed", "message": "The splat could not be downloaded: \(error.localizedDescription)"])
  }

  // MARK: Drawing

  func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) { setNeedsDisplay() }

  func draw(in view: MTKView) {
    guard let renderer, let queue = commandQueue, let pass = view.currentRenderPassDescriptor,
      let drawable = view.currentDrawable
    else { return }
    guard inFlight.wait(timeout: .now()) == .success else {
      DispatchQueue.main.async { [weak self] in self?.setNeedsDisplay() }
      return
    }
    guard let buffer = queue.makeCommandBuffer(), let encoder = buffer.makeRenderCommandEncoder(descriptor: pass) else {
      inFlight.signal()
      return
    }
    let slot = renderer.encode(encoder, size: view.drawableSize)
    let generation = renderer.currentGeneration
    encoder.endEncoding()
    buffer.addCompletedHandler { [inFlight, weak renderer] _ in
      inFlight.signal()
      if let slot {
        DispatchQueue.main.async { renderer?.release(slot: slot, generation: generation) }
      }
    }
    buffer.present(drawable)
    buffer.commit()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      attached = true
    } else if attached {
      loadToken += 1  // leaving the screen abandons a download or parse in flight
      download?.task.cancel()
      download = nil
      // A URLSession keeps its delegate alive until it is invalidated, so release it or this view never goes away.
      session?.invalidateAndCancel()
      session = nil
    }
  }

  // MARK: Gestures

  private func addGestures() {
    let orbit = UIPanGestureRecognizer(target: self, action: #selector(handleOrbit(_:)))
    orbit.minimumNumberOfTouches = 1
    orbit.maximumNumberOfTouches = 1
    let slide = UIPanGestureRecognizer(target: self, action: #selector(handleSlide(_:)))
    slide.minimumNumberOfTouches = 2
    slide.maximumNumberOfTouches = 2
    let pinch = UIPinchGestureRecognizer(target: self, action: #selector(handlePinch(_:)))
    let reset = UITapGestureRecognizer(target: self, action: #selector(handleReset))
    reset.numberOfTapsRequired = 2
    for recognizer in [slide, pinch] { recognizer.delegate = self }
    [orbit, slide, pinch, reset].forEach(addGestureRecognizer)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    true
  }

  private func cameraChanged() {
    renderer?.updateOrder()
    setNeedsDisplay()
  }

  @objc private func handleOrbit(_ gesture: UIPanGestureRecognizer) {
    let move = gesture.translation(in: self)
    gesture.setTranslation(.zero, in: self)
    renderer?.camera.orbit(dYaw: -Float(move.x) * 0.006, dPitch: Float(move.y) * 0.006)
    cameraChanged()
  }

  @objc private func handleSlide(_ gesture: UIPanGestureRecognizer) {
    let move = gesture.translation(in: self)
    gesture.setTranslation(.zero, in: self)
    let height = max(bounds.height, 1)
    renderer?.camera.pan(dx: Float(move.x / height), dy: Float(move.y / height))
    cameraChanged()
  }

  @objc private func handlePinch(_ gesture: UIPinchGestureRecognizer) {
    renderer?.camera.zoom(by: Float(gesture.scale))
    gesture.scale = 1
    cameraChanged()
  }

  @objc private func handleReset() { resetCamera() }
}
