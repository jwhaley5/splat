internal import Foundation
internal import NitroModules
internal import NitroUIRenderer

final class HybridSplatView: HybridSplatViewSpec {
  typealias AllowedChildrenType = Never
  let view = SplatMetalView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  var onStateChange: (any Callback<String, Void>)? {
    didSet {
      view.onState = { [weak self] event in
        do { try self?.onStateChange?.callSync(event) }
        catch { NSLog("Splat state callback failed: %@", String(describing: error)) }
      }
    }
  }

  var onCameraGesture: (any Callback<String, Void>)? {
    didSet {
      view.onGesture = { [weak self] gesture in
        do { try self?.onCameraGesture?.callSync(gesture) }
        catch { NSLog("Splat gesture callback failed: %@", String(describing: error)) }
      }
    }
  }

  func assemble() throws { view.assemble() }

  func burst() throws { view.burst() }

  func load(url: String, cacheKey: String) throws {
    guard let target = URL(string: url), target.scheme == "https" else { throw RuntimeError("Invalid splat address") }
    view.load(url: target, cacheKey: cacheKey)
  }

  func showSample() throws { view.showSample() }

  var sceneBackground: String {
    get { view.backgroundHex }
    set { view.backgroundHex = newValue }
  }

  var autoRotate: Bool {
    get { view.autoRotate }
    set { view.autoRotate = newValue }
  }

  var opensInLandscape: Bool {
    get { view.opensInLandscape }
    set { view.opensInLandscape = newValue }
  }

  var disablesBackSwipe: Bool {
    get { view.disablesBackSwipe }
    set { view.disablesBackSwipe = newValue }
  }

  func resetView() throws { view.resetCamera() }

  func shareSplat(cacheKey: String, name: String) throws {
    do { try view.share(cacheKey: cacheKey, name: name) }
    catch { throw RuntimeError(error.localizedDescription) }
  }
}
