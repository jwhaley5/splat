internal import Foundation
internal import simd

/// A camera that orbits a target point. World up is -Y, the COLMAP convention the pipeline writes, and the view
/// matrix uses the same convention: +X right, +Y down, +Z forward.
struct OrbitCamera {
  static let up = SIMD3<Float>(0, -1, 0)
  static let verticalFieldOfView: Float = 60 * .pi / 180

  var target: SIMD3<Float>
  var yaw: Float
  var pitch: Float
  var distance: Float
  var sceneRadius: Float

  private let home: (target: SIMD3<Float>, yaw: Float, pitch: Float, distance: Float)

  init(target: SIMD3<Float>, radius: Float) {
    let start = (target: target, yaw: Float(0.6), pitch: Float(0.25), distance: radius * 0.9)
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

  mutating func zoom(by factor: Float) {
    distance = min(max(distance / factor, sceneRadius * 0.01), sceneRadius * 8)
  }

  /// Slides the scene with the finger, by a fraction of the view size.
  mutating func pan(dx: Float, dy: Float) {
    target += (-right * dx + -down * dy) * distance * 1.2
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
