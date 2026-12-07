internal import Foundation
internal import simd

/// A camera that orbits a target point. World up is -Y, the COLMAP convention the pipeline writes, and the view
/// matrix uses the same convention: +X right, +Y down, +Z forward.
struct OrbitCamera {
  static let up = SIMD3<Float>(0, -1, 0)
  static let verticalFieldOfView: Float = 60 * .pi / 180
  /// Starting distance from the target, as a fraction of the scene radius. Close enough to read a room scan.
  static let startDistance: Float = 0.5
  /// World size of one view height at distance 1, so screen moves can be turned into world moves exactly.
  static let viewHeightPerDistance: Float = 2 * tan(verticalFieldOfView / 2)

  var target: SIMD3<Float>
  var yaw: Float
  var pitch: Float
  var distance: Float
  var sceneRadius: Float

  private let home: (target: SIMD3<Float>, yaw: Float, pitch: Float, distance: Float)

  init(target: SIMD3<Float>, radius: Float, distance: Float = OrbitCamera.startDistance, pitch: Float = 0.25) {
    let start = (target: target, yaw: Float(0.6), pitch: pitch, distance: radius * distance)
    self.target = start.target
    self.yaw = start.yaw
    self.pitch = start.pitch
    self.distance = start.distance
    self.sceneRadius = radius
    self.home = start
  }

  mutating func reset() {
    target = home.target
    yaw = home.yaw
    pitch = home.pitch
    distance = home.distance
  }

  /// Direction the camera looks along.
  var forward: SIMD3<Float> {
    let horizontal = SIMD3<Float>(cos(yaw), 0, sin(yaw))
    return simd_normalize(cos(pitch) * horizontal - sin(pitch) * Self.up)
  }

  var eye: SIMD3<Float> { target - forward * distance }

  var right: SIMD3<Float> { simd_normalize(simd_cross(-Self.up, forward)) }
  var down: SIMD3<Float> { simd_cross(forward, right) }

  var nearPlane: Float { max(sceneRadius * 0.002, 1e-3) }

  mutating func orbit(dYaw: Float, dPitch: Float) {
    yaw += dYaw
    pitch = min(max(pitch + dPitch, -1.45), 1.45)
  }

  /// Closest the camera orbits its target, as a fraction of the scene radius. Zooming in past it flies forward.
  static let closestOrbit: Float = 0.12
  /// Travel per pinch never drops below this share of the scene radius, so flying keeps a steady pace up close.
  static let flyStep: Float = 0.5

  /// Zooms by `factor` (above 1 moves closer) toward the scene point under `focus`, which stays where it is on screen.
  /// `focus` is the offset from the view's centre in view heights (+x right, +y down).
  ///
  /// Zooming in first tightens the orbit, then flies: once the orbit reaches `closestOrbit`, the camera and its target
  /// move forward together along the ray through the fingers, so a pinch can carry you through a room instead of
  /// stopping short of the target. Zooming out widens the orbit.
  mutating func zoom(by factor: Float, focus: SIMD2<Float> = .zero, limit: Float = .infinity) {
    guard factor > 0, factor.isFinite else { return }
    let sideways = (right * focus.x + down * focus.y) * Self.viewHeightPerDistance
    if factor < 1 {
      let old = distance
      distance = min(distance / factor, sceneRadius * 8)
      target += sideways * (old - distance)
      return
    }
    // `limit` caps how far the camera may move toward the fingers, so it stops in front of a surface.
    let travel = min((1 - 1 / factor) * max(distance, sceneRadius * Self.flyStep), max(0, limit))
    let floor = sceneRadius * Self.closestOrbit
    let tighten = min(travel, max(0, distance - floor))
    distance -= tighten
    target += sideways * tighten
    let fly = travel - tighten
    if fly > 0 {
      target += simd_normalize(forward + sideways) * fly
    }
  }

  /// Direction from the camera through the screen point `focus` (offset from the centre in view heights).
  func ray(through focus: SIMD2<Float>) -> SIMD3<Float> {
    simd_normalize(forward + (right * focus.x + down * focus.y) * Self.viewHeightPerDistance)
  }

  /// The starting distance, for the fly-in when a splat opens.
  var homeDistance: Float { home.distance }

  /// Slides the scene so the point under the fingers follows them. `dx` and `dy` are in view heights.
  mutating func pan(dx: Float, dy: Float) {
    target += (-right * dx + -down * dy) * distance * Self.viewHeightPerDistance
  }

  /// Turns the view around the vertical axis through the target. Positive turns the scene clockwise on screen.
  mutating func turn(by angle: Float) {
    yaw += angle
  }

  /// World to view: rows are the camera axes, so this maps +X right, +Y down, +Z forward.
  var viewMatrix: simd_float4x4 {
    let r = right, d = down, f = forward, e = eye
    return simd_float4x4(columns: (
      SIMD4(r.x, d.x, f.x, 0),
      SIMD4(r.y, d.y, f.y, 0),
      SIMD4(r.z, d.z, f.z, 0),
      SIMD4(-simd_dot(r, e), -simd_dot(d, e), -simd_dot(f, e), 1)
    ))
  }
}
