internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

// Adapted from t3code's HybridKeyboardInsetView (MIT, Copyright (c) 2026 T3 Tools Inc.,
// https://github.com/pingdotgg/t3code apps/mobile-nitro/Modules/T3UIKit), without its chat anchoring.
final class HybridKeyboardInsetView: HybridKeyboardInsetViewSpec {
  typealias AllowedChildrenType = any View

  let view = KeyboardInsetHostView()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
}

/// Follows `keyboardLayoutGuide` through a hidden tracker view. UIKit lays the tracker out inside the
/// keyboard's own animation block, and frame by frame during interactive dismissal, so whatever
/// `layoutSubviews` changes moves with the keyboard.
final class KeyboardInsetHostView: UIView {
  private let tracker = UIView()
  private var appliedInset: CGFloat = 0
  private weak var insetScrollView: UIScrollView?

  override init(frame: CGRect) {
    super.init(frame: frame)
    tracker.isHidden = true
    tracker.isUserInteractionEnabled = false
    tracker.translatesAutoresizingMaskIntoConstraints = false
    addSubview(tracker)
    // Overlap is measured from the guide's top edge, which is the keyboard's top whenever it is up, so
    // the guide's resting position (safe area or screen bottom) only matters on iOS 17 and later.
    if #available(iOS 17.0, *) {
      keyboardLayoutGuide.usesBottomSafeArea = false
    }
    // The tracker spans the keyboard itself, so its top is the keyboard's top edge in this view and it
    // never conflicts with this view's own bounds when the keyboard is hidden.
    NSLayoutConstraint.activate([
      tracker.leadingAnchor.constraint(equalTo: leadingAnchor),
      tracker.widthAnchor.constraint(equalToConstant: 1),
      tracker.topAnchor.constraint(equalTo: keyboardLayoutGuide.topAnchor),
      tracker.bottomAnchor.constraint(equalTo: keyboardLayoutGuide.bottomAnchor),
    ])
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  /// NitroUI's single-line field does not handle Return (margelo/nitro-ui#1240). A field with an
  /// editingDidEndOnExit action resigns on Return, so the focused field gets one when the keyboard opens.
  @objc private func returnPressed() {}

  private func letReturnCloseKeyboard() {
    guard let field = firstResponderField(in: self) else { return }
    if field.actions(forTarget: self, forControlEvent: .editingDidEndOnExit) == nil {
      field.addTarget(self, action: #selector(returnPressed), for: .editingDidEndOnExit)
    }
  }

  private func firstResponderField(in view: UIView) -> UITextField? {
    if let field = view as? UITextField, field.isFirstResponder { return field }
    for subview in view.subviews {
      if let found = firstResponderField(in: subview) { return found }
    }
    return nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    // How far the keyboard reaches above this view's bottom edge. Zero when hidden or undocked below.
    let overlap = max(0, bounds.height - tracker.frame.minY)
    let children = subviews.filter { $0 !== tracker }
    let rider = children.last
    let riderTransform = CGAffineTransform(translationX: 0, y: -overlap)
    if let rider, rider.transform != riderTransform {
      rider.transform = riderTransform
    }
    if overlap > 0, appliedInset == 0 {
      letReturnCloseKeyboard()
    }
    applyInset(overlap, searching: children.dropLast())
  }

  /// The rider sits below the scroll view in the layout, so while it rides up the scroll view loses
  /// exactly the keyboard's overlap at its bottom.
  private func applyInset(_ inset: CGFloat, searching children: ArraySlice<UIView>) {
    if insetScrollView == nil || insetScrollView?.isDescendant(of: self) != true {
      insetScrollView = nil
      if let scrollView = children.lazy.compactMap({ self.firstScrollView(in: $0) }).first {
        insetScrollView = scrollView
        scrollView.keyboardDismissMode = .interactive
        appliedInset = 0
      }
    }
    guard let scrollView = insetScrollView else { return }
    let delta = inset - appliedInset
    guard delta != 0 else { return }
    appliedInset = inset
    scrollView.contentInset.bottom += delta
    scrollView.verticalScrollIndicatorInsets.bottom += delta
    // Leave the offset alone so UIKit can scroll a focused field into view; only clamp when a
    // shrinking inset leaves it past the new end.
    let minY = -scrollView.adjustedContentInset.top
    let maxY = max(
      minY,
      scrollView.contentSize.height + scrollView.adjustedContentInset.bottom - scrollView.bounds.height)
    if scrollView.contentOffset.y > maxY {
      scrollView.contentOffset.y = maxY
    }
  }

  private func firstScrollView(in view: UIView) -> UIScrollView? {
    if let scrollView = view as? UIScrollView, !(scrollView is UITextView) { return scrollView }
    if view is KeyboardInsetHostView { return nil }
    for subview in view.subviews {
      if let found = firstScrollView(in: subview) { return found }
    }
    return nil
  }
}
