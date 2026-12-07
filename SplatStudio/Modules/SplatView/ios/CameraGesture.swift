internal import UIKit
internal import UIKit.UIGestureRecognizerSubclass

/// One recognizer for every camera gesture, so fingers can be added or lifted mid-gesture without the camera
/// jumping or getting stuck in one mode.
///
/// Each step compares only the touches present in both the previous and the current event. Adding or lifting a
/// finger therefore starts a new baseline instead of reading as a jump. One finger orbits; two or more pan with
/// their centroid, pinch with their spread and turn with their twist, all at once. Velocities are smoothed so the
/// view can coast after the fingers lift. This is the model used by map and 3D viewers (Apple Maps, three.js
/// OrbitControls' combined dolly-pan, Google Earth), instead of separate pan, pinch and rotation recognizers that
/// each claim the touches for themselves.
final class CameraGestureRecognizer: UIGestureRecognizer {
  struct Step {
    /// One-finger movement in points; zero when two or more fingers are down.
    var orbit: CGVector = .zero
    /// Centroid movement in points.
    var pan: CGVector = .zero
    /// Spread ratio, above 1 when the fingers move apart.
    var scale: CGFloat = 1
    /// Twist in radians, positive clockwise on screen.
    var twist: CGFloat = 0
    /// Centroid of the fingers in the view, for zooming toward it.
    var focus: CGPoint = .zero
  }

  /// Per-second rates at the moment the last finger lifted, for coasting.
  struct Velocity {
    var orbit: CGVector = .zero
    var pan: CGVector = .zero
    var logScale: CGFloat = 0
    var twist: CGFloat = 0
  }

  var onStep: ((Step) -> Void)?
  var onEnd: ((Velocity) -> Void)?

  private var touches: [UITouch] = []
  private var last: [ObjectIdentifier: CGPoint] = [:]
  private var lastTime: TimeInterval = 0
  private var velocity = Velocity()

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesBegan(touches, with: event)
    for touch in touches where !self.touches.contains(touch) {
      self.touches.append(touch)
      last[ObjectIdentifier(touch)] = touch.location(in: view)
    }
    lastTime = event.timestamp
    if state == .possible {
      velocity = Velocity()
      state = .began
    }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesMoved(touches, with: event)
    let now = Dictionary(uniqueKeysWithValues: self.touches.map { (ObjectIdentifier($0), $0.location(in: view)) })
    let shared = self.touches.map(ObjectIdentifier.init).filter { last[$0] != nil && now[$0] != nil }
    guard !shared.isEmpty else { return }
    let before = shared.compactMap { last[$0] }
    let after = shared.compactMap { now[$0] }
    var step = Step()
    let centreBefore = Self.centroid(before)
    let centreAfter = Self.centroid(after)
    step.focus = centreAfter
    if shared.count == 1 {
      step.orbit = CGVector(dx: after[0].x - before[0].x, dy: after[0].y - before[0].y)
    } else {
      step.pan = CGVector(dx: centreAfter.x - centreBefore.x, dy: centreAfter.y - centreBefore.y)
      let spreadBefore = Self.spread(before, around: centreBefore)
      let spreadAfter = Self.spread(after, around: centreAfter)
      if spreadBefore > 8, spreadAfter > 8 { step.scale = spreadAfter / spreadBefore }
      // The first two fingers, in the order they touched down, define the twist.
      step.twist = Self.wrap(Self.angle(after[0], after[1]) - Self.angle(before[0], before[1]))
    }
    track(step, at: event.timestamp)
    last = now
    onStep?(step)
    state = .changed
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesEnded(touches, with: event)
    lift(touches, at: event.timestamp, cancelled: false)
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    super.touchesCancelled(touches, with: event)
    lift(touches, at: event.timestamp, cancelled: true)
  }

  override func reset() {
    super.reset()
    touches = []
    last = [:]
  }

  private func lift(_ lifted: Set<UITouch>, at time: TimeInterval, cancelled: Bool) {
    touches.removeAll { lifted.contains($0) }
    for touch in lifted { last[ObjectIdentifier(touch)] = nil }
    guard touches.isEmpty else {
      // The remaining fingers carry on from here; their rates are for a different gesture, so drop them.
      velocity = Velocity()
      return
    }
    // A pause before lifting means the user wanted the view to stay put.
    let idle = time - lastTime
    onEnd?(cancelled || idle > 0.08 ? Velocity() : velocity)
    state = cancelled ? .cancelled : .ended
  }

  /// Smooths per-second rates over the last few events, so one jittery event does not decide the coast.
  private func track(_ step: Step, at time: TimeInterval) {
    let dt = time - lastTime
    lastTime = time
    guard dt > 0.001 else { return }
    let blend = CGFloat(min(1, dt / 0.05))
    func mix(_ old: CGFloat, _ new: CGFloat) -> CGFloat { old + (new - old) * blend }
    let rate = 1 / CGFloat(dt)
    velocity.orbit = CGVector(dx: mix(velocity.orbit.dx, step.orbit.dx * rate), dy: mix(velocity.orbit.dy, step.orbit.dy * rate))
    velocity.pan = CGVector(dx: mix(velocity.pan.dx, step.pan.dx * rate), dy: mix(velocity.pan.dy, step.pan.dy * rate))
    velocity.logScale = mix(velocity.logScale, log(step.scale) * rate)
    velocity.twist = mix(velocity.twist, step.twist * rate)
  }

  private static func centroid(_ points: [CGPoint]) -> CGPoint {
    let count = CGFloat(points.count)
    return CGPoint(x: points.map(\.x).reduce(0, +) / count, y: points.map(\.y).reduce(0, +) / count)
  }

  private static func spread(_ points: [CGPoint], around centre: CGPoint) -> CGFloat {
    points.map { hypot($0.x - centre.x, $0.y - centre.y) }.reduce(0, +) / CGFloat(points.count)
  }

  private static func angle(_ a: CGPoint, _ b: CGPoint) -> CGFloat { atan2(b.y - a.y, b.x - a.x) }

  private static func wrap(_ angle: CGFloat) -> CGFloat {
    var value = angle
    while value > .pi { value -= 2 * .pi }
    while value < -.pi { value += 2 * .pi }
    return value
  }
}
