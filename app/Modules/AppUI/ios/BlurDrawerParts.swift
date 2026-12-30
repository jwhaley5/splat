internal import UIKit

// Adapted from expo-blur-drawer (MIT, Copyright (c) 2026 Mehdi Davoodi,
// https://github.com/mahdidavoodi7/expo-blur-drawer), cut down to a left drawer with fixed settings.

/// The numbers and formulas of the motion.
enum DrawerMotion {
  /// A critically damped spring: it arrives fast and never swings past the end on its own.
  static let response: CGFloat = 0.35
  static let stiffness: CGFloat = pow(2 * .pi / response, 2)
  static let damping: CGFloat = 4 * .pi / response
  /// How far ahead, in seconds, the release speed is followed to decide where the drawer lands.
  static let projection: CGFloat = 0.12
  static let rubberBandStrength: CGFloat = 0.55
  /// An opening drag has to start this close to the left edge, so drags on the page stay the page's.
  static let edgeWidth: CGFloat = 32
  static let blurRadius: CGFloat = 24
  /// The share of the radius left at the far side.
  static let blurFalloff: CGFloat = 0.3

  /// The velocity of the spring `time` seconds after it started at `offset` from its end.
  static func springVelocity(offset: CGFloat, velocity: CGFloat, time: CGFloat) -> CGFloat {
    let omega = 2 * .pi / response
    let push = velocity + omega * offset
    return (velocity - omega * push * time) * exp(-omega * time)
  }

  static func rubberBand(_ distance: CGFloat, dimension: CGFloat) -> CGFloat {
    guard distance > 0, dimension > 0 else { return 0 }
    return (1 - 1 / (distance * rubberBandStrength / dimension + 1)) * dimension
  }

  /// The drag that shows as `shown`, so a finger can catch a stretched drawer without a jump.
  static func inverseRubberBand(_ shown: CGFloat, dimension: CGFloat) -> CGFloat {
    guard shown > 0, dimension > 0 else { return 0 }
    let ratio = min(shown / dimension, 0.99)
    return dimension / rubberBandStrength * (ratio / (1 - ratio))
  }

  /// Finger travel to progress. 0 is closed, 1 is open, above 1 is stretched.
  static func progress(forTravel travel: CGFloat, slide: CGFloat, dimension: CGFloat) -> CGFloat {
    guard slide > 0 else { return 0 }
    if travel <= slide { return max(0, travel / slide) }
    return 1 + rubberBand(travel - slide, dimension: dimension) / slide
  }

  static func travel(forProgress progress: CGFloat, slide: CGFloat, dimension: CGFloat) -> CGFloat {
    if progress <= 1 { return max(0, progress) * slide }
    return slide + inverseRubberBand((progress - 1) * slide, dimension: dimension)
  }

  static func shouldOpen(progress: CGFloat, velocity: CGFloat) -> Bool {
    return progress + velocity * projection > 0.5
  }

  /// How far the panel slides while it fades in; also how far a drag has to go to open it.
  static func slideDistance(width: CGFloat) -> CGFloat {
    return min(width, 430) * 0.4
  }
}

/// Everything drawn over the page: the blur, the tint and the sliding panel. It sits inside the drawer
/// view, or in the keyboard's window while a keyboard is up.
final class DrawerOverlay: UIView {
  let blurView = ProgressiveBlurView()
  let tintView = TintGradientView()
  let panelHost = PassthroughView()

  var slideDistance: CGFloat = 0
  /// When false the panel fades without sliding, for Reduce Motion.
  var slides = true
  /// True while touches belong to the drawer. While it closes they go to the page again.
  var acceptsTouches = false
  var onEscape: (() -> Bool)?

  /// An invisible layer that runs the same spring as everything else. Its position is the progress on
  /// screen, which is how a finger can catch the drawer halfway.
  private let clock = CALayer()
  private static let clockScale: CGFloat = 1000
  private static let animationKey = "appui.drawer.spring"

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    isHidden = true
    layer.addSublayer(clock)
    for view in [blurView, tintView, panelHost] as [UIView] {
      view.frame = bounds
      view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      addSubview(view)
    }
    render(0)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    return acceptsTouches ? super.hitTest(point, with: event) : nil
  }

  override func accessibilityPerformEscape() -> Bool {
    return onEscape?() ?? false
  }

  var presentedProgress: CGFloat {
    return (clock.presentation() ?? clock).position.x / Self.clockScale
  }

  func render(_ progress: CGFloat) {
    let shown = min(max(progress, 0), 1)
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    clock.position.x = progress * Self.clockScale
    blurView.setAmount(shown)
    tintView.layer.opacity = Float(shown)
    panelHost.layer.opacity = Float(shown)
    panelHost.layer.transform = CATransform3DMakeTranslation(panelOffset(progress), 0, 0)
    CATransaction.commit()
  }

  /// Runs the spring in the render server, so a busy main thread cannot make it stutter.
  /// `velocity` is in progress per second.
  func spring(from start: CGFloat, to end: CGFloat, velocity: CGFloat, completion: @escaping () -> Void) {
    render(end)
    let distance = end - start
    let initialVelocity = abs(distance) > 0.0001 ? velocity / distance : 0
    let makeAnimation = { (keyPath: String, from: CGFloat, to: CGFloat) -> CASpringAnimation in
      let animation = CASpringAnimation(keyPath: keyPath)
      animation.mass = 1
      animation.stiffness = DrawerMotion.stiffness
      animation.damping = DrawerMotion.damping
      animation.initialVelocity = initialVelocity
      animation.fromValue = from
      animation.toValue = to
      animation.duration = animation.settlingDuration
      animation.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
      return animation
    }

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    let clockAnimation = makeAnimation("position.x", start * Self.clockScale, end * Self.clockScale)
    clockAnimation.delegate = AnimationEnd(completion)
    clock.add(clockAnimation, forKey: Self.animationKey)
    let fadeFrom = min(max(start, 0), 1)
    let fadeTo = min(max(end, 0), 1)
    for layer in [tintView.layer, panelHost.layer] {
      layer.add(makeAnimation("opacity", fadeFrom, fadeTo), forKey: Self.animationKey)
    }
    panelHost.layer.add(
      makeAnimation("transform.translation.x", panelOffset(start), panelOffset(end)),
      forKey: Self.animationKey + ".slide")
    blurView.animateAmount(from: start, to: end, animation: makeAnimation)
    CATransaction.commit()
  }

  func stopAnimations() {
    clock.removeAnimation(forKey: Self.animationKey)
    tintView.layer.removeAnimation(forKey: Self.animationKey)
    panelHost.layer.removeAnimation(forKey: Self.animationKey)
    panelHost.layer.removeAnimation(forKey: Self.animationKey + ".slide")
    blurView.stopAnimation()
  }

  private func panelOffset(_ progress: CGFloat) -> CGFloat {
    return slides ? (progress - 1) * slideDistance : 0
  }
}

/// A blur that is full at the left edge and weaker toward the right.
///
/// UIKit has no public API for this. It sets Core Animation's `variableBlur` filter on the backdrop of a
/// `UIVisualEffectView`, which is private API that App Review could reject. Without that filter it falls
/// back to an even system material that fades in.
final class ProgressiveBlurView: UIVisualEffectView {
  private static let filterName = "appuiDrawer"
  private static let radiusKeyPath = "filters.\(filterName).inputRadius"
  private static let animationKey = "appui.drawer.radius"

  private let filter: NSObject?
  private var amount: CGFloat = 0

  init() {
    let filter = Self.makeVariableFilter()
    self.filter = filter
    super.init(effect: UIBlurEffect(style: filter == nil ? .systemUltraThinMaterialDark : .regular))
    isUserInteractionEnabled = false
    installFilter()
    setAmount(0)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  private var backdropLayer: CALayer? {
    return subviews.first?.layer
  }

  func setAmount(_ value: CGFloat) {
    amount = min(max(value, 0), 1)
    if filter == nil {
      layer.opacity = Float(amount)
    } else {
      backdropLayer?.setValue(amount * DrawerMotion.blurRadius, forKeyPath: Self.radiusKeyPath)
    }
  }

  func animateAmount(
    from start: CGFloat, to end: CGFloat, animation: (String, CGFloat, CGFloat) -> CASpringAnimation
  ) {
    let from = min(max(start, 0), 1)
    setAmount(end)
    if filter == nil {
      layer.add(animation("opacity", from, amount), forKey: Self.animationKey)
    } else if let backdropLayer {
      let radius = DrawerMotion.blurRadius
      backdropLayer.add(animation(Self.radiusKeyPath, from * radius, amount * radius), forKey: Self.animationKey)
    }
  }

  func stopAnimation() {
    layer.removeAnimation(forKey: Self.animationKey)
    backdropLayer?.removeAnimation(forKey: Self.animationKey)
  }

  private func installFilter() {
    guard let filter, let backdropLayer else { return }
    // UIKit's own filters and tint are replaced: the drawer draws its tint itself.
    backdropLayer.filters = [filter]
    for view in subviews.dropFirst() {
      view.alpha = 0
    }
    if let window {
      backdropLayer.setValue(window.screen.scale, forKey: "scale")
    }
  }

  /// UIKit writes its own filters back when the view changes window or appearance.
  private func restoreFilterIfNeeded() {
    guard filter != nil, let backdropLayer else { return }
    let current = (backdropLayer.filters as? [NSObject])?.first
    if current?.value(forKey: "name") as? String != Self.filterName
      || subviews.dropFirst().contains(where: { $0.alpha != 0 }) {
      installFilter()
      setAmount(amount)
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    restoreFilterIfNeeded()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard let window else { return }
    restoreFilterIfNeeded()
    if filter != nil {
      backdropLayer?.setValue(window.screen.scale, forKey: "scale")
    }
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    restoreFilterIfNeeded()
  }

  private static func makeVariableFilter() -> NSObject? {
    let selector = NSSelectorFromString("filterWithType:")
    guard let mask = makeMaskImage(),
      let filterClass = NSClassFromString("CAFilter") as? NSObject.Type,
      filterClass.responds(to: selector),
      let filter = filterClass.perform(selector, with: "variableBlur")?.takeUnretainedValue() as? NSObject
    else {
      return nil
    }
    filter.setValue(filterName, forKey: "name")
    filter.setValue(0, forKey: "inputRadius")
    filter.setValue(mask, forKey: "inputMaskImage")
    filter.setValue(true, forKey: "inputNormalizeEdges")
    return filter
  }

  /// The alpha of this image, stretched over the view, is the share of the radius at each point.
  private static func makeMaskImage() -> CGImage? {
    let width = 256
    let height = 4
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    for x in 0..<width {
      let distance = CGFloat(x) / CGFloat(width - 1)
      let ease = distance * distance * (3 - 2 * distance)
      let strength = 1 - (1 - DrawerMotion.blurFalloff) * ease
      let alpha = UInt8((strength * 255).rounded())
      for y in 0..<height {
        pixels[(y * width + x) * 4 + 3] = alpha
      }
    }
    return pixels.withUnsafeMutableBytes { buffer -> CGImage? in
      CGContext(
        data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
      )?.makeImage()
    }
  }
}

/// Knows whether the keyboard is up and which window draws it. No app window can go above the keyboard,
/// so a view that has to cover it is moved into that window.
final class DrawerKeyboard {
  static let shared = DrawerKeyboard()
  static let willAppear = Notification.Name("AppUIDrawerKeyboardWillAppear")
  static let didHide = Notification.Name("AppUIDrawerKeyboardDidHide")

  private(set) var isVisible = false
  private weak var window: UIWindow?

  private init() {
    let center = NotificationCenter.default
    for name in [
      UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillShowNotification,
      UIResponder.keyboardDidShowNotification,
    ] {
      center.addObserver(self, selector: #selector(frameWillChange), name: name, object: nil)
    }
    center.addObserver(
      self, selector: #selector(keyboardDidHide), name: UIResponder.keyboardDidHideNotification, object: nil)
    center.addObserver(
      self, selector: #selector(windowDidBecomeVisible), name: UIWindow.didBecomeVisibleNotification, object: nil)
  }

  /// The window to add a view to that has to cover the keyboard, while the keyboard is on screen.
  var visibleWindow: UIWindow? {
    guard isVisible else { return nil }
    if !Self.isUsable(window) {
      window = Self.findKeyboardWindow()
    }
    return Self.isUsable(window) ? window : nil
  }

  private static func isUsable(_ window: UIWindow?) -> Bool {
    guard let window else { return false }
    return !window.isHidden && window.windowScene != nil
  }

  private static func isKeyboardWindow(_ window: UIWindow) -> Bool {
    return NSStringFromClass(type(of: window)).contains("KeyboardWindow")
  }

  /// For a keyboard window that became visible before anything listened.
  private static func findKeyboardWindow() -> UIWindow? {
    for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
      if let window = scene.windows.last(where: { isKeyboardWindow($0) && !$0.isHidden }) {
        return window
      }
    }
    return nil
  }

  @objc private func windowDidBecomeVisible(_ notification: Notification) {
    if let window = notification.object as? UIWindow, Self.isKeyboardWindow(window) {
      self.window = window
    }
  }

  @objc private func frameWillChange(_ notification: Notification) {
    guard let frame = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
    let screen = (notification.object as? UIScreen) ?? UIScreen.main
    if frame.height > 0 && frame.minY < screen.bounds.height - 1 {
      isVisible = true
      if visibleWindow != nil {
        NotificationCenter.default.post(name: Self.willAppear, object: nil)
      }
    }
  }

  @objc private func keyboardDidHide() {
    isVisible = false
    NotificationCenter.default.post(name: Self.didHide, object: nil)
  }
}

/// Lets touches through where it has no content.
final class PassthroughView: UIView {
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let hit = super.hitTest(point, with: event)
    return hit === self ? nil : hit
  }
}

/// The tint over the blur, from `color` at the left edge to clear at the right.
final class TintGradientView: UIView {
  override class var layerClass: AnyClass {
    return CAGradientLayer.self
  }

  var color: UIColor = .clear {
    didSet { updateColors() }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    updateColors()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  private func updateColors() {
    guard let gradient = layer as? CAGradientLayer else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradient.startPoint = CGPoint(x: 0, y: 0.5)
    gradient.endPoint = CGPoint(x: 1, y: 0.5)
    gradient.colors = [color.cgColor, color.withAlphaComponent(0).cgColor]
    CATransaction.commit()
  }
}

private final class AnimationEnd: NSObject, CAAnimationDelegate {
  private let completion: () -> Void

  init(_ completion: @escaping () -> Void) {
    self.completion = completion
  }

  func animationDidStop(_ animation: CAAnimation, finished: Bool) {
    completion()
  }
}
