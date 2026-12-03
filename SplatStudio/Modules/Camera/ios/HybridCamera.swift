internal import AVFoundation
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer
internal import QuickLook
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
  private var previewController: PhotoPreviewController?

  func capture() throws { view.capture() }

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
    guard let root = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
      .flatMap({ $0.windows }).first(where: { $0.isKeyWindow })?.rootViewController else {
      throw RuntimeError("Unable to show photo")
    }
    var presenter = root
    while let next = presenter.presentedViewController { presenter = next }
    let controller = PhotoPreviewController(url: url)
    previewController = controller
    presenter.present(controller, animated: true)
  }
}

final class CameraPreview: UIView, AVCapturePhotoCaptureDelegate {
  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "com.example.splatstudio.camera")
  private let photoOutput = AVCapturePhotoOutput()
  private let preview = AVCaptureVideoPreviewLayer()
  var onStatus: ((String) -> Void)?
  private var configured = false // Accessed only on sessionQueue.
  private var active = false // Accessed only on the main thread.
  private var takingPhoto = false
  private var ready = false

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    preview.session = session
    preview.videoGravity = .resizeAspectFill
    layer.addSublayer(preview)

  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    active = window != nil
    if active { requestCamera() } else {
      ready = false
      sessionQueue.async { [session] in if session.isRunning { session.stopRunning() } }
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
    sessionQueue.async { [weak self] in
      guard let self else { return }
      if !self.configured {
        do {
          guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) else {
            throw NSError(domain: "Camera", code: 1, userInfo: [NSLocalizedDescriptionKey: "No back camera available."])
          }
          let input = try AVCaptureDeviceInput(device: camera)
          self.session.beginConfiguration()
          guard self.session.canAddInput(input), self.session.canAddOutput(self.photoOutput) else {
            self.session.commitConfiguration()
            throw NSError(domain: "Camera", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unable to configure the camera."])
          }
          self.session.sessionPreset = .photo
          self.session.addInput(input)
          self.session.addOutput(self.photoOutput)
          self.session.commitConfiguration()
          self.configured = true
        } catch {
          DispatchQueue.main.async { [weak self] in self?.show(error.localizedDescription) }
          return
        }
      }
      if !self.session.isRunning { self.session.startRunning() }
      DispatchQueue.main.async { [weak self] in
        guard let self, self.active else { return }
        self.ready = true
        self.show("Move around your subject and take photos.")
      }
    }
  }

  private func show(_ message: String) { onStatus?(message) }

  func capture() {
    guard ready, !takingPhoto, active else { show("Camera is not ready yet."); return }
    takingPhoto = true
    show("Taking photo…")
    sessionQueue.async { [photoOutput] in
      let settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg])
      photoOutput.capturePhoto(with: settings, delegate: self)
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
