internal import Foundation
internal import simd

/// A colourful scene made of Gaussians in code, for the opening page: a spiral galaxy with a bright core, a tilted
/// rainbow ring, three glowing orbs and a light dust field, about 27,000 Gaussians. Nothing is downloaded or
/// bundled. Each call shifts the colours so the page does not look the same every launch.
enum SplatShowcase {
  static func make(seed: UInt64 = UInt64.random(in: 1...UInt64.max)) -> SplatCloud {
    var random = SeededRandom(seed: seed)
    let hueShift = random.next()
    var splats: [GPUSplat] = []
    splats.reserveCapacity(28_000)

    func add(_ position: SIMD3<Float>, _ colour: SIMD3<Float>, size: Float, alpha: Float) {
      // Raw 3D Gaussian Splatting values: position, DC colour, logit opacity, log scale, w-first quaternion.
      let dc = (colour - 0.5) / 0.28209479177387814
      let a = min(max(alpha, 0.01), 0.99)
      let logScale = log(size)
      let values: [Float] = [
        position.x, position.y, position.z, dc.x, dc.y, dc.z, log(a / (1 - a)),
        logScale, logScale, logScale, 1, 0, 0, 0,
      ]
      if let splat = SplatCloud.makeSplat(values) { splats.append(splat) }
    }

    // World up is -Y (the COLMAP convention the viewer uses), so the galaxy disk lies in the XZ plane.
    let arms = 3
    for index in 0..<14_000 {
      let t = random.next()
      let arm = Float(index % arms)
      let radius = 0.06 + pow(t, 0.8) * 1.05
      let angle = t * 4.2 * .pi + arm * 2 * .pi / Float(arms) + random.gaussian() * 0.22 * (1.1 - t)
      let height = random.gaussian() * 0.035 * (1.2 - t)
      let position = SIMD3(cos(angle) * radius, height, sin(angle) * radius)
      let hue = fract(0.78 - t * 0.32 + hueShift)
      let colour = mix(SIMD3<Float>(1, 0.95, 0.85), hsv(hue, 0.85, 1), t: min(1, t * 3))
      add(position, colour, size: 0.012 + random.next() * 0.018, alpha: 0.55 + random.next() * 0.35)
    }
    for _ in 0..<2_000 {
      let position = SIMD3(random.gaussian(), random.gaussian() * 0.45, random.gaussian()) * 0.11
      add(position, SIMD3(1, 0.92, 0.75), size: 0.02 + random.next() * 0.02, alpha: 0.8)
    }

    // A rainbow ring, tilted so it crosses in front of the galaxy.
    let tilt = simd_quatf(angle: 0.45, axis: SIMD3(1, 0, 0.3))
    for _ in 0..<5_000 {
      let angle = random.next() * 2 * .pi
      let tube = random.next() * 2 * .pi
      let minor = 0.045 * sqrt(random.next())
      let major: Float = 1.45
      let local = SIMD3(cos(angle) * (major + minor * cos(tube)), minor * sin(tube), sin(angle) * (major + minor * cos(tube)))
      add(tilt.act(local), hsv(fract(angle / (2 * .pi) + hueShift), 0.8, 1), size: 0.014, alpha: 0.75)
    }

    // Three glowing orbs on the ring, each a soft shell around a bright centre.
    for orb in 0..<3 {
      let angle = Float(orb) * 2 * .pi / 3 + 0.4
      let centre = tilt.act(SIMD3(cos(angle), 0, sin(angle)) * 1.45)
      let colour = hsv(fract(Float(orb) / 3 + hueShift + 0.1), 0.7, 1)
      for _ in 0..<1_500 {
        let direction = simd_normalize(SIMD3(random.gaussian(), random.gaussian(), random.gaussian()))
        let distance = 0.16 * pow(random.next(), 0.5)
        add(centre + direction * distance, mix(SIMD3<Float>(1, 1, 1), colour, t: distance / 0.16), size: 0.016, alpha: 0.7)
      }
    }

    // Faint dust so the space around the scene has depth while it turns.
    for _ in 0..<2_500 {
      let direction = simd_normalize(SIMD3(random.gaussian(), random.gaussian() * 0.6, random.gaussian()))
      let position = direction * (0.6 + random.next() * 1.8)
      add(position, mix(SIMD3<Float>(0.75, 0.85, 1), hsv(fract(hueShift + 0.55), 0.5, 1), t: random.next()), size: 0.006 + random.next() * 0.008, alpha: 0.35 + random.next() * 0.4)
    }

    let (centre, radius) = SplatCloud.robustBounds(splats)
    var cloud = SplatCloud(splats: splats, center: centre, radius: radius)
    // Seen from outside and a little above, so the whole scene fits with room to turn.
    cloud.startDistance = 2.6
    cloud.startPitch = 0.42
    return cloud
  }

  private static func hsv(_ h: Float, _ s: Float, _ v: Float) -> SIMD3<Float> {
    let k = SIMD3<Float>(5, 3, 1)
    let p = abs(fract(SIMD3(repeating: h) + k / 6) * 6 - 3)
    let rgb = simd_clamp(p - 1, SIMD3(repeating: 0), SIMD3(repeating: 1))
    return v * mix(SIMD3<Float>(repeating: 1), rgb, t: s)
  }

  private static func fract(_ value: Float) -> Float { value - floor(value) }
  private static func fract(_ value: SIMD3<Float>) -> SIMD3<Float> { value - floor(value) }
}

/// A small deterministic generator (SplitMix64), so a seed always gives the same scene.
private struct SeededRandom {
  private var state: UInt64

  init(seed: UInt64) { state = seed }

  /// Uniform in [0, 1).
  mutating func next() -> Float {
    state &+= 0x9E37_79B9_7F4A_7C15
    var z = state
    z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
    z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
    z ^= z >> 31
    return Float(z >> 40) / Float(1 << 24)
  }

  /// Standard normal, by Box-Muller.
  mutating func gaussian() -> Float {
    let u = max(next(), 1e-7)
    let v = next()
    return sqrt(-2 * log(u)) * cos(2 * .pi * v)
  }
}
