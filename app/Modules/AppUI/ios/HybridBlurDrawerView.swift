internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// Adapted from expo-blur-drawer (MIT, Copyright (c) 2026 Mehdi Davoodi,
// https://github.com/mahdidavoodi7/expo-blur-drawer): left side only, no footer, fixed blur and edge.
final class HybridBlurDrawerView: HybridBlurDrawerViewSpec {
  typealias AllowedChildrenType = any View

  let view = BlurDrawerHostView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  /// The page first, then the panel.
  private var children: [UIView] = []

  var isOpen: Bool {
    get { view.isOpen }
    set { view.setOpen(newValue) }
  }

  var onOpenChange: (any Callback<Bool, Void>)? {
    didSet {
      view.onOpenChange = { [weak self] open in
        do { try self?.onOpenChange?.callSync(open) }
        catch { NSLog("Drawer callback failed: %@", String(describing: error)) }
      }
    }
  }

  var tint: String = "#00000000" {
    didSet { view.setTint(UIColor(drawerHex: tint) ?? .clear) }
  }

  func appendChild(child: any HybridViewSpec) throws {
    let childView = child.view
    children.removeAll { $0 === childView }
    children.append(childView)
    child.parentReference = self
    view.arrange(children)
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    if child === beforeChild { return }
    let childView = child.view
    let beforeView = beforeChild.view
    children.removeAll { $0 === childView }
    guard let index = children.firstIndex(where: { $0 === beforeView }) else {
      throw RuntimeError("Drawer sibling is missing.")
    }
    children.insert(childView, at: index)
    child.parentReference = self
    view.arrange(children)
  }

  func removeChild(child: any HybridViewSpec) throws {
    let childView = child.view
    children.removeAll { $0 === childView }
    childView.removeFromSuperview()
    child.parentReference = nil
    view.arrange(children)
  }
}

/// The page with the drawer over it. It owns the gestures and the state.
final class BlurDrawerHostView: UIView {
  var onOpenChange: ((Bool) -> Void)?
  private(set) var isOpen = false

  private enum Phase {
    case resting
    case dragging
    case settling
  }

  private var phase: Phase = .resting
  private var progress: CGFloat = 0
  private var dragStartTravel: CGFloat = 0
  private var springID = 0
  private var springStart = (offset: CGFloat(0), velocity: CGFloat(0), time: CFTimeInterval(0))

  private let contentHost = UIView()
  private let overlay = DrawerOverlay()
  private weak var keyboardWindow: UIWindow?
  private var isRaised = false

  private lazy var openPan = DrawerPanGestureRecognizer(target: self, action: #selector(handlePan))
  private lazy var closePan = DrawerPanGestureRecognizer(target: self, action: #selector(handlePan))
  private lazy var outsideTap = UITapGestureRecognizer(target: self, action: #selector(handleOutsideTap))
  private lazy var gestureRules = DrawerGestureRules(drawer: self)

  override init(frame: CGRect) {
    super.init(frame: frame)
    // Starts listening for the keyboard window before any keyboard comes up.
    _ = DrawerKeyboard.shared
    addSubview(contentHost)
    addSubview(overlay)
    overlay.slides = !UIAccessibility.isReduceMotionEnabled

    for pan in [openPan, closePan] {
      pan.maximumNumberOfTouches = 1
      pan.delegate = gestureRules
    }
    outsideTap.delegate = gestureRules
    addGestureRecognizer(openPan)
    overlay.addGestureRecognizer(closePan)
    overlay.addGestureRecognizer(outsideTap)
    overlay.onEscape = { [weak self] in
      self?.close() ?? false
    }

    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(keyboardWillAppear), name: DrawerKeyboard.willAppear, object: nil)
    center.addObserver(self, selector: #selector(keyboardDidHide), name: DrawerKeyboard.didHide, object: nil)
    center.addObserver(
      self, selector: #selector(reduceMotionChanged),
      name: UIAccessibility.reduceMotionStatusDidChangeNotification, object: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  // MARK: - Children and props

  /// The renderer lays children out in this view's coordinates; both hosts cover its bounds.
  func arrange(_ children: [UIView]) {
    for (index, child) in children.enumerated() {
      (index == 0 ? contentHost : overlay.panelHost).addSubview(child)
    }
  }

  func setTint(_ color: UIColor) {
    overlay.tintView.color = color
  }

  func setOpen(_ open: Bool) {
    guard open != isOpen else { return }
    guard window != nil, !bounds.isEmpty else {
      isOpen = open
      rest(at: open ? 1 : 0)
      return
    }
    if phase == .dragging {
      // JavaScript wins over the finger. The pans' cancellation is ignored once the phase has moved on.
      phase = .resting
      openPan.cancel()
      closePan.cancel()
    }
    settle(open: open)
  }

  // MARK: - Layout

  override func layoutSubviews() {
    super.layoutSubviews()
    contentHost.frame = bounds
    placeOverlay()
    overlay.slideDistance = slideDistance
    if phase == .resting {
      overlay.render(progress)
    }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      // The screen went away. Nothing may stay behind above the keyboard.
      moveOverlayInline()
      if phase != .resting {
        rest(at: isOpen ? 1 : 0)
      }
    }
  }

  private var slideDistance: CGFloat {
    return DrawerMotion.slideDistance(width: bounds.width)
  }

  private func placeOverlay() {
    var frame = bounds
    if isRaised, let window, let keyboardWindow {
      let onScreen = convert(bounds, to: window.screen.coordinateSpace)
      frame = keyboardWindow.convert(onScreen, from: keyboardWindow.screen.coordinateSpace)
    }
    if overlay.frame != frame {
      overlay.frame = frame
    }
  }

  // MARK: - Moving

  private var currentProgress: CGFloat {
    return phase == .settling ? overlay.presentedProgress : progress
  }

  /// In progress per second.
  private var currentVelocity: CGFloat {
    guard phase == .settling else { return 0 }
    return DrawerMotion.springVelocity(
      offset: springStart.offset, velocity: springStart.velocity,
      time: CGFloat(CACurrentMediaTime() - springStart.time))
  }

  /// Runs the spring from wherever the drawer is. Without a `velocity` it keeps the one it has.
  private func settle(open: Bool, velocity: CGFloat? = nil) {
    let start = currentProgress
    let velocity = velocity ?? currentVelocity
    // One transaction, so Core Animation cannot draw the end state for a frame before the spring starts.
    CATransaction.begin()
    defer { CATransaction.commit() }
    if open {
      raiseAboveKeyboardIfNeeded()
    } else {
      overlay.endEditing(true)
    }
    isOpen = open
    runSpring(from: start, velocity: velocity)
  }

  private func runSpring(from start: CGFloat, velocity: CGFloat) {
    let open = isOpen
    let end: CGFloat = open ? 1 : 0
    overlay.stopAnimations()
    progress = end
    springID += 1
    let id = springID
    guard abs(start - end) > 0.0005 || abs(velocity) > 0.01 else {
      rest(at: end)
      return
    }
    phase = .settling
    springStart = (offset: start - end, velocity: velocity, time: CACurrentMediaTime())
    show()
    overlay.spring(from: start, to: end, velocity: velocity) { [weak self] in
      guard let self, self.springID == id, self.phase == .settling else { return }
      self.rest(at: end)
      if open {
        UIAccessibility.post(notification: .screenChanged, argument: self.overlay.panelHost)
      }
    }
  }

  private func rest(at value: CGFloat) {
    CATransaction.begin()
    defer { CATransaction.commit() }
    springID += 1
    phase = .resting
    progress = value
    overlay.stopAnimations()
    overlay.render(value)
    show()
    if value <= 0 || !DrawerKeyboard.shared.isVisible {
      moveOverlayInline()
    }
  }

  /// Matches visibility, touches and accessibility to the state.
  private func show() {
    overlay.isHidden = !(isOpen || progress > 0 || phase != .resting)
    overlay.acceptsTouches = isOpen
    overlay.accessibilityViewIsModal = isOpen
    contentHost.accessibilityElementsHidden = isOpen
  }

  // MARK: - Gestures

  @objc private func handlePan(_ pan: UIPanGestureRecognizer) {
    let slide = max(slideDistance, 1)
    switch pan.state {
    case .began:
      beginDrag()
      // The way to recognition is not part of the drag. Counting it would make the drawer jump.
      pan.setTranslation(.zero, in: nil)
    case .changed:
      guard phase == .dragging else { return }
      let travel = dragStartTravel + pan.translation(in: nil).x
      progress = DrawerMotion.progress(forTravel: travel, slide: slide, dimension: bounds.width)
      overlay.render(progress)
    case .ended:
      guard phase == .dragging else { return }
      endDrag(velocity: pan.velocity(in: nil).x / slide)
    case .cancelled, .failed:
      guard phase == .dragging else { return }
      endDrag(velocity: 0)
    default:
      break
    }
  }

  private func beginDrag() {
    let start = currentProgress
    CATransaction.begin()
    defer { CATransaction.commit() }
    springID += 1
    overlay.stopAnimations()
    raiseAboveKeyboardIfNeeded()
    phase = .dragging
    progress = start
    dragStartTravel = DrawerMotion.travel(forProgress: start, slide: max(slideDistance, 1), dimension: bounds.width)
    overlay.render(start)
    show()
  }

  private func endDrag(velocity: CGFloat) {
    changeState(to: DrawerMotion.shouldOpen(progress: progress, velocity: velocity), velocity: velocity)
  }

  @objc private func handleOutsideTap(_ tap: UITapGestureRecognizer) {
    _ = close()
  }

  private func close() -> Bool {
    guard isOpen, phase != .dragging else { return false }
    changeState(to: false)
    return true
  }

  /// A change that started here, which JavaScript has to hear about.
  private func changeState(to open: Bool, velocity: CGFloat? = nil) {
    let changed = open != isOpen
    settle(open: open, velocity: velocity)
    if changed {
      onOpenChange?(open)
    }
  }

  fileprivate func allowsStart(of pan: UIPanGestureRecognizer) -> Bool {
    guard phase != .dragging else { return false }
    let translation = pan.translation(in: nil)
    // A very fast flick can get here before it has any translation.
    let direction = translation == .zero ? pan.velocity(in: nil) : translation
    guard abs(direction.x) > abs(direction.y) else { return false }
    return pan === closePan || phase == .settling || direction.x > 0
  }

  fileprivate func isOpenPan(_ recognizer: UIGestureRecognizer) -> Bool {
    return recognizer === openPan
  }

  fileprivate func isOutsidePanel(_ view: UIView?) -> Bool {
    return view === overlay
  }

  /// While the drawer is open its touches belong to the overlay's recognizers. While it is closed the
  /// opening pan only sees touches that start at the left edge, so the page keeps every other drag.
  fileprivate func receives(_ touch: UITouch, for recognizer: UIGestureRecognizer) -> Bool {
    guard recognizer === openPan else { return isOpen }
    return !isOpen && (phase == .settling || touch.location(in: self).x <= DrawerMotion.edgeWidth)
  }

  // MARK: - Over the keyboard

  private func raiseAboveKeyboardIfNeeded() {
    guard !isRaised, window != nil, let target = DrawerKeyboard.shared.visibleWindow,
      // The keyboard of a field in the drawer belongs above the drawer.
      !overlay.containsFirstResponder
    else {
      return
    }
    keyboardWindow = target
    isRaised = true
    moveOverlay(to: target)
  }

  private func moveOverlayInline() {
    guard isRaised else { return }
    keyboardWindow = nil
    isRaised = false
    moveOverlay(to: self)
  }

  /// Takes the overlay to another window without a visible jump, also in the middle of a spring.
  private func moveOverlay(to parent: UIView) {
    let shown = currentProgress
    let velocity = currentVelocity
    let wasHidden = overlay.isHidden
    CATransaction.begin()
    defer { CATransaction.commit() }
    overlay.stopAnimations()
    // UIKit leaves out glass that enters a window while it cannot be seen, and never adds it later.
    // None of this is drawn, because the transaction ends with the right values.
    overlay.isHidden = false
    overlay.render(1)
    parent.addSubview(overlay)
    placeOverlay()
    overlay.layoutIfNeeded()
    overlay.render(shown)
    overlay.isHidden = wasHidden
    if phase == .settling {
      // A window change ends all animations.
      runSpring(from: shown, velocity: velocity)
    }
  }

  @objc private func keyboardWillAppear() {
    guard isOpen || phase != .resting else { return }
    // UIKit sends this from inside the keyboard's animation.
    UIView.performWithoutAnimation {
      raiseAboveKeyboardIfNeeded()
    }
  }

  @objc private func keyboardDidHide() {
    // The keyboard's window is about to be hidden, and the overlay with it.
    moveOverlayInline()
  }

  @objc private func reduceMotionChanged() {
    overlay.slides = !UIAccessibility.isReduceMotionEnabled
    if phase == .resting {
      overlay.render(progress)
    }
  }
}

extension UIView {
  fileprivate var containsFirstResponder: Bool {
    return isFirstResponder || subviews.contains { $0.containsFirstResponder }
  }
}

extension UIColor {
  /// `#RRGGBB` or `#RRGGBBAA`.
  fileprivate convenience init?(drawerHex hex: String) {
    var digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    if digits.count == 6 { digits += "FF" }
    guard digits.count == 8, let value = UInt32(digits, radix: 16) else { return nil }
    self.init(
      red: CGFloat((value >> 24) & 0xFF) / 255, green: CGFloat((value >> 16) & 0xFF) / 255,
      blue: CGFloat((value >> 8) & 0xFF) / 255, alpha: CGFloat(value & 0xFF) / 255)
  }
}

final class DrawerPanGestureRecognizer: UIPanGestureRecognizer {
  func cancel() {
    if isEnabled {
      isEnabled = false
      isEnabled = true
    }
  }
}

/// Decides between the drawer and the other gestures on the screen.
private final class DrawerGestureRules: NSObject, UIGestureRecognizerDelegate {
  private weak var drawer: BlurDrawerHostView?

  init(drawer: BlurDrawerHostView) {
    self.drawer = drawer
  }

  func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return true }
    return drawer?.allowsStart(of: pan) ?? false
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    if gestureRecognizer is UITapGestureRecognizer {
      return drawer?.isOutsidePanel(touch.view) ?? false
    }
    // A slider needs the sideways drag for itself.
    return !(touch.view is UISlider) && (drawer?.receives(touch, for: gestureRecognizer) ?? false)
  }

  /// Gestures on the page, such as the splat's camera, which starts on touch down, wait for an edge drag
  /// to turn out not to be the drawer's. They only wait for touches that start at the edge.
  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
  ) -> Bool {
    guard let drawer, drawer.isOpenPan(gestureRecognizer), !(other is DrawerPanGestureRecognizer),
      let view = other.view
    else {
      return false
    }
    return view.isDescendant(of: drawer)
  }

  /// The drawer waits for the navigation stack's back swipe.
  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer, shouldRequireFailureOf other: UIGestureRecognizer
  ) -> Bool {
    guard gestureRecognizer is DrawerPanGestureRecognizer else { return false }
    if other is UIScreenEdgePanGestureRecognizer { return true }
    var responder: UIResponder? = other.view
    while let current = responder {
      if let controller = current as? UINavigationController {
        if other === controller.interactivePopGestureRecognizer { return true }
        if #available(iOS 26.0, *), other === controller.interactiveContentPopGestureRecognizer { return true }
        return false
      }
      responder = current.next
    }
    return false
  }
}
