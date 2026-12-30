internal import Foundation
internal import MetalKit
internal import UIKit

/// Shows a Gaussian splat and lets the user orbit, zoom and pan around it.
///
/// The view downloads a splat once and keeps it in the Caches directory, then parses it off the main thread. It
/// draws only when the camera or the sort order changes, so it costs nothing while idle.
final class SplatMetalView: MTKView, MTKViewDelegate, UIGestureRecognizerDelegate, URLSessionDownloadDelegate {
  var onState: ((String) -> Void)?
  /// Called after each camera gesture with JSON naming what it moved (`orbit`, `zoom`, `pan`), or `{"reset": true}`
  /// after a double-tap.
  var onGesture: ((String) -> Void)?

  private var renderer: SplatRenderer?
  private var commandQueue: MTLCommandQueue?
  private let inFlight = DispatchSemaphore(value: 2)
  private var loadToken = 0
  private var session: URLSession?
  private var download: (task: URLSessionDownloadTask, destination: URL, key: String, token: Int)?
  private var attached = false
  /// The last load or sample request, repeated when the view comes back after leaving before it finished.
  private var lastRequest: (() -> Void)?
  private var resumeOnAttach = false
  private var startupError: String?

  init() {
    super.init(frame: .zero, device: MTLCreateSystemDefaultDevice())
    colorPixelFormat = .bgra8Unorm
    clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 1)  // the app's black background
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
    lastRequest = { [weak self] in self?.load(url: url, cacheKey: cacheKey) }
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
            self.startIntro()
            self.startPendingAssemble()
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
    if let scene = window?.windowScene {
      attached = true
      orientationScene = scene
      yieldEnclosingScrolls()
      if opensInLandscape { requestOrientation(.landscape, in: scene) }
      if disablesBackSwipe { setBackSwipe(enabled: false) }
      // Leaving the screen abandons a download or build in flight; coming back finishes it.
      if resumeOnAttach {
        resumeOnAttach = false
        lastRequest?()
      }
      updateSpin()
      setNeedsDisplay()
    } else if attached {
      stopCoasting()
      stopIntro()
      stopScatter()
      updateSpin()
      if disablesBackSwipe { setBackSwipe(enabled: true) }
      if opensInLandscape { requestOrientation(.portrait, in: orientationScene) }
      resumeOnAttach = lastRequest != nil && !(renderer?.hasCloud ?? false)
      loadToken += 1  // leaving the screen abandons a download or parse in flight
      download?.task.cancel()
      download = nil
      // A URLSession keeps its delegate alive until it is invalidated, so release it or this view never goes away.
      session?.invalidateAndCancel()
      session = nil
    }
  }

  // MARK: Gestures

  private var coast: CADisplayLink?
  private var coastVelocity = CameraGestureRecognizer.Velocity()
  private var coastTime: CFTimeInterval = 0

  private let cameraGesture = CameraGestureRecognizer()
  private let resetGesture = UITapGestureRecognizer()

  private func addGestures() {
    let camera = cameraGesture
    camera.delegate = self
    camera.onStep = { [weak self] step in
      self?.touching = true
      self?.updateSpin()
      self?.noteGesture(step)
      self?.apply(step)
    }
    camera.onEnd = { [weak self] velocity in
      self?.touching = false
      self?.reportGesture()
      self?.startCoasting(velocity)
      self?.updateSpin()
    }
    let reset = resetGesture
    reset.addTarget(self, action: #selector(handleReset))
    reset.numberOfTapsRequired = 2
    reset.delegate = self
    [camera, reset].forEach(addGestureRecognizer)
  }

  /// The camera and double-tap gestures run together; anything else (a scroll view the splat sits in) does not.
  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    let own: [UIGestureRecognizer] = [cameraGesture, resetGesture]
    return own.contains(other)
  }

  /// Inside a scroll view, a drag that starts on the splat moves the camera and one anywhere else scrolls: the
  /// scroll view's pan waits for the camera gesture, which only ever sees touches that land on this view.
  private func yieldEnclosingScrolls() {
    var ancestor = superview
    while let view = ancestor {
      if let scroll = view as? UIScrollView { scroll.panGestureRecognizer.require(toFail: cameraGesture) }
      ancestor = view.superview
    }
  }

  private func cameraChanged() {
    renderer?.updateOrder()
    setNeedsDisplay()
  }

  private static let orbitPerPoint: Float = 0.006
  /// How close flying gets to the surface under the fingers, as a share of the scene radius.
  private static let surfaceStandoff: Float = 0.06

  private func apply(_ step: CameraGestureRecognizer.Step) {
    stopCoasting()
    stopIntro()
    guard let renderer else { return }
    let height = Float(max(bounds.height, 1))
    renderer.camera.orbit(dYaw: -Float(step.orbit.dx) * Self.orbitPerPoint, dPitch: Float(step.orbit.dy) * Self.orbitPerPoint)
    renderer.camera.pan(dx: Float(step.pan.dx) / height, dy: Float(step.pan.dy) / height)
    renderer.camera.turn(by: Float(step.twist))
    if step.scale != 1 {
      let focus = SIMD2(Float(step.focus.x - bounds.midX), Float(step.focus.y - bounds.midY)) / height
      // Fly toward what is under the fingers and stop just in front of it, instead of passing through walls.
      var limit = Float.infinity
      if step.scale > 1 {
        let camera = renderer.camera
        if let surface = renderer.surfaceDistance(from: camera.eye, along: camera.ray(through: focus)) {
          limit = surface - camera.sceneRadius * Self.surfaceStandoff
        }
      }
      renderer.camera.zoom(by: Float(step.scale), focus: focus, limit: limit)
    }
    cameraChanged()
  }

  /// Lets the view glide on after a flick and slow to a stop, like a scroll view.
  private func startCoasting(_ velocity: CameraGestureRecognizer.Velocity) {
    stopCoasting()
    let moving = hypot(velocity.orbit.dx, velocity.orbit.dy) > 60 || hypot(velocity.pan.dx, velocity.pan.dy) > 60
      || abs(velocity.twist) > 0.3 || abs(velocity.logScale) > 0.3
    guard moving, renderer != nil else { return }
    coastVelocity = velocity
    coastTime = CACurrentMediaTime()
    let link = CADisplayLink(target: self, selector: #selector(stepCoast(_:)))
    link.add(to: .main, forMode: .common)
    coast = link
  }

  @objc private func stepCoast(_ link: CADisplayLink) {
    let now = CACurrentMediaTime()
    let dt = CGFloat(min(now - coastTime, 1.0 / 30))
    coastTime = now
    var step = CameraGestureRecognizer.Step()
    step.orbit = CGVector(dx: coastVelocity.orbit.dx * dt, dy: coastVelocity.orbit.dy * dt)
    step.pan = CGVector(dx: coastVelocity.pan.dx * dt, dy: coastVelocity.pan.dy * dt)
    step.twist = coastVelocity.twist * dt
    step.scale = exp(coastVelocity.logScale * dt)
    step.focus = CGPoint(x: bounds.midX, y: bounds.midY)
    // Lose about 95% of the speed per second.
    let keep = exp(-3 * dt)
    coastVelocity.orbit = CGVector(dx: coastVelocity.orbit.dx * keep, dy: coastVelocity.orbit.dy * keep)
    coastVelocity.pan = CGVector(dx: coastVelocity.pan.dx * keep, dy: coastVelocity.pan.dy * keep)
    coastVelocity.twist *= keep
    coastVelocity.logScale *= keep
    let link = coast
    coast = nil  // apply() stops coasting; keep the link running across this step
    apply(step)
    coast = link
    let slow = hypot(coastVelocity.orbit.dx, coastVelocity.orbit.dy) < 5 && hypot(coastVelocity.pan.dx, coastVelocity.pan.dy) < 5
      && abs(coastVelocity.twist) < 0.02 && abs(coastVelocity.logScale) < 0.02
    if slow { stopCoasting() }
  }

  private func stopCoasting() {
    guard let link = coast else { return }
    link.invalidate()
    coast = nil
    updateSpin()
  }

  @objc private func handleReset() {
    stopCoasting()
    stopIntro()
    resetCamera()
    sendGesture(["reset": true])
  }

  /// What the gesture in progress has moved so far, reported once when it ends.
  private var gestureMoved = (orbit: false, zoom: false, pan: false)

  private func noteGesture(_ step: CameraGestureRecognizer.Step) {
    if hypot(step.orbit.dx, step.orbit.dy) > 0.5 { gestureMoved.orbit = true }
    if hypot(step.pan.dx, step.pan.dy) > 0.5 { gestureMoved.pan = true }
    if abs(step.scale - 1) > 0.002 { gestureMoved.zoom = true }
  }

  private func reportGesture() {
    let moved = gestureMoved
    gestureMoved = (false, false, false)
    guard moved.orbit || moved.zoom || moved.pan else { return }
    sendGesture(["orbit": moved.orbit, "zoom": moved.zoom, "pan": moved.pan])
  }

  private func sendGesture(_ gesture: [String: Any]) {
    guard onGesture != nil, let data = try? JSONSerialization.data(withJSONObject: gesture),
      let json = String(data: data, encoding: .utf8)
    else { return }
    // Never call into JavaScript while JavaScript is still inside the call that led here.
    DispatchQueue.main.async { [weak self] in self?.onGesture?(json) }
  }

  // MARK: Options

  var opensInLandscape = false
  /// `#RRGGBB` behind the splat. Anything unreadable leaves the current colour.
  var backgroundHex = "#000000" {
    didSet {
      let hex = backgroundHex.hasPrefix("#") ? String(backgroundHex.dropFirst()) : backgroundHex
      guard hex.count == 6, let value = UInt32(hex, radix: 16) else { return }
      clearColor = MTLClearColor(
        red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255,
        blue: Double(value & 0xFF) / 255, alpha: 1)
      setNeedsDisplay()
    }
  }
  var disablesBackSwipe = false
  var autoRotate = false {
    didSet { updateSpin() }
  }

  /// Shows the studio room generated in code. It is built off the main thread, like a parsed file.
  func showSample() {
    lastRequest = { [weak self] in self?.showSample() }
    loadToken += 1
    let token = loadToken
    download?.task.cancel()
    download = nil
    if let startupError {
      emit(["type": "failed", "message": startupError])
      return
    }
    emit(["type": "loading"])
    DispatchQueue.global(qos: .userInitiated).async { [weak self] in
      let cloud = SplatStudioRoom.shared
      DispatchQueue.main.async {
        guard let self, token == self.loadToken, let renderer = self.renderer else { return }
        do {
          try renderer.setCloud(cloud)
          self.emit(["type": "ready", "gaussians": cloud.splats.count])
          self.startIntro()
          self.startPendingAssemble()
          self.setNeedsDisplay()
        } catch {
          self.emit(["type": "failed", "message": error.localizedDescription])
        }
      }
    }
  }

  // MARK: Fly-in

  private var intro: CADisplayLink?
  private var introStart: CFTimeInterval = 0
  private static let introSeconds: CFTimeInterval = 1.4
  private static let introFrom: Float = 2.4

  /// Opens a splat by gliding in from farther out to the starting view, so the space reads as a place you enter.
  private func startIntro() {
    stopIntro()
    guard let renderer, window != nil else { return }
    renderer.camera.distance = renderer.camera.homeDistance * Self.introFrom
    introStart = CACurrentMediaTime()
    let link = CADisplayLink(target: self, selector: #selector(stepIntro(_:)))
    link.add(to: .main, forMode: .common)
    intro = link
    updateSpin()
    cameraChanged()
  }

  @objc private func stepIntro(_ link: CADisplayLink) {
    guard let renderer else { return stopIntro() }
    let t = Float(min(1, (CACurrentMediaTime() - introStart) / Self.introSeconds))
    let eased = 1 - pow(1 - t, 3)  // ease out: quick start, gentle arrival
    let home = renderer.camera.homeDistance
    renderer.camera.distance = home * (Self.introFrom + (1 - Self.introFrom) * eased)
    cameraChanged()
    if t >= 1 { stopIntro() }
  }

  private func stopIntro() {
    guard let link = intro else { return }
    link.invalidate()
    intro = nil
    updateSpin()
  }

  // MARK: Assemble and burst

  private var scatterLink: CADisplayLink?
  private var scatterStart: CFTimeInterval = 0
  private var scatterSeconds: CFTimeInterval = 1
  private var scatterCurve: (Float) -> Float = { _ in 0 }
  private var assembleWhenReady = false

  /// Condenses the scene out of a swirl of sparks. Asked before the splat is ready, it plays as the splat appears.
  /// With Reduce Motion on, the scene just appears.
  func assemble() {
    guard !UIAccessibility.isReduceMotionEnabled else { return }
    guard let renderer, renderer.hasCloud else {
      assembleWhenReady = true  // plays as the splat appears
      return
    }
    guard window != nil else { return }  // nobody would see it now, so it is not saved for later
    playScatter(seconds: 2.4) { 1 - $0 }
  }

  /// Flings the scene apart into sparks and lets it settle back together. Nothing happens with Reduce Motion on.
  func burst() {
    guard !UIAccessibility.isReduceMotionEnabled, renderer?.hasCloud == true, window != nil else { return }
    playScatter(seconds: 2.2) { t in
      if t < 0.28 {
        let out = t / 0.28
        return 1 - (1 - out) * (1 - out)  // fast out
      }
      let back = (t - 0.28) / 0.72
      return 1 - back * back * (3 - 2 * back)  // gentle settle
    }
  }

  private func startPendingAssemble() {
    guard assembleWhenReady else { return }
    assembleWhenReady = false
    guard window != nil else { return }
    renderer?.scatter = 1  // the first frame shows sparks, not the finished scene
    assemble()
  }

  /// Runs the scatter amount through `curve` (time 0 to 1 in, scatter 0 to 1 out) over `seconds`.
  private func playScatter(seconds: CFTimeInterval, curve: @escaping (Float) -> Float) {
    stopScatter()
    scatterSeconds = seconds
    scatterCurve = curve
    scatterStart = CACurrentMediaTime()
    renderer?.scatter = curve(0)
    let link = CADisplayLink(target: self, selector: #selector(stepScatter(_:)))
    link.add(to: .main, forMode: .common)
    scatterLink = link
    setNeedsDisplay()
  }

  @objc private func stepScatter(_ link: CADisplayLink) {
    let t = Float(min(1, (CACurrentMediaTime() - scatterStart) / scatterSeconds))
    renderer?.scatter = scatterCurve(t)
    setNeedsDisplay()
    if t >= 1 { stopScatter() }
  }

  /// Ends any scatter animation with the scene whole.
  private func stopScatter() {
    scatterLink?.invalidate()
    scatterLink = nil
    if renderer?.scatter != 0 {
      renderer?.scatter = 0
      setNeedsDisplay()
    }
  }

  // MARK: Auto-rotate

  private var spin: CADisplayLink?
  private var spinTime: CFTimeInterval = 0
  private var touching = false
  /// Radians per second: a full turn in about 40 seconds.
  private static let spinSpeed: Float = 0.16

  /// Spins only while on screen, with a scene, and while nobody is touching or coasting, so it costs nothing
  /// once the page is covered or left.
  private func updateSpin() {
    let wanted = autoRotate && window != nil && !touching && coast == nil && intro == nil && (renderer?.hasCloud ?? false)
    if wanted, spin == nil {
      spinTime = CACurrentMediaTime()
      let link = CADisplayLink(target: self, selector: #selector(stepSpin(_:)))
      link.preferredFrameRateRange = CAFrameRateRange(minimum: 24, maximum: 30, preferred: 30)
      link.add(to: .main, forMode: .common)
      spin = link
    } else if !wanted, let link = spin {
      link.invalidate()
      spin = nil
    }
  }

  @objc private func stepSpin(_ link: CADisplayLink) {
    let now = CACurrentMediaTime()
    let dt = Float(min(now - spinTime, 0.1))
    spinTime = now
    renderer?.camera.turn(by: Self.spinSpeed * dt)
    cameraChanged()
  }

  // MARK: Back swipe

  private weak var navigation: UINavigationController?

  /// Every drag on the splat moves the camera, so the stack's swipe-back (from the edge, and from anywhere on iOS 26
  /// and later) is off while the viewer is on screen; the close button leaves it.
  private func setBackSwipe(enabled: Bool) {
    if !enabled {
      navigation = sequence(first: self as UIResponder, next: { $0.next })
        .lazy.compactMap { ($0 as? UIViewController)?.navigationController }.first
    }
    guard let navigation else { return }
    navigation.interactivePopGestureRecognizer?.isEnabled = enabled
    if #available(iOS 26.0, *) {
      navigation.interactiveContentPopGestureRecognizer?.isEnabled = enabled
    }
  }

  // MARK: Orientation

  private weak var orientationScene: UIWindowScene?

  /// The viewer opens in landscape, which suits a room; turning the phone upright still works. Leaving the viewer
  /// returns the app to portrait.
  private func requestOrientation(_ orientations: UIInterfaceOrientationMask, in scene: UIWindowScene?) {
    guard #available(iOS 16.0, *), let scene else { return }
    scene.requestGeometryUpdate(.iOS(interfaceOrientations: orientations)) { error in
      NSLog("Splat viewer orientation request failed: %@", error.localizedDescription)
    }
  }
}
