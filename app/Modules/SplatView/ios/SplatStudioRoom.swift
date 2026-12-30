internal import Foundation
internal import simd

/// A small studio built from Gaussians in code, for the opening page: a closed room with four walls, a ceiling, a wood
/// floor and a window. A desk with a monitor sits under the window, a bookshelf and floor lamp along one wall, a sofa
/// with a canvas above it and a coffee table along the opposite wall, and a door and sideboard on the fourth. Nothing
/// is downloaded or bundled, and the same seed always builds the same room.
///
/// Lighting is baked into each Gaussian's colour: soft ambient light, sun through the window (with shadows cast by the
/// furniture), a warm pool from the lamp, darker corners, and contact shadows under the furniture.
///
/// The room is designed in metres with +Y up and converted to the viewer's convention (world up is -Y) as each
/// Gaussian is written. The camera stands inside, near the middle at eye height, and turns in place.
enum SplatStudioRoom {
  /// The room, built on first use and kept for the rest of the launch: the sign-in, walkthrough and home screens
  /// each show it, and building it again for every one left each screen blank for a while.
  static let shared = make()

  static func make(seed: UInt64 = 0x5EED_57D1_0000_0001) -> SplatCloud {
    var builder = Builder(seed: seed)
    // The room shell, window, door, ceiling, lamp and rug are placed in room coordinates. Each wall's furniture is laid
    // out against a 1.5 m half-width and moved out to its wall by `offset`, which writing and lighting both apply.
    let out = Room.half - 1.5
    builder.buildRoom()
    builder.buildWindow()
    builder.buildDoor()
    builder.buildCeiling()
    builder.buildLamp()
    builder.place(SIMD3(0, 0, out)) { $0.buildDesk(); $0.buildChair() }
    builder.place(SIMD3(out, 0, 0)) { $0.buildBookshelf() }
    builder.place(SIMD3(-out, 0, out)) { $0.buildPlant() }
    builder.place(SIMD3(-out, 0, 0)) { $0.buildPoster(); $0.buildSofa(); $0.buildCoffeeTable() }
    builder.place(SIMD3(-out, 0, -out)) { $0.buildSideboard() }
    builder.buildRug()
    builder.buildSunbeam()

    // Framed explicitly instead of from the Gaussians' spread. The orbit target is a standing eye height near the
    // middle of the room, and the camera circles it only 25 cm away, so auto-rotate turns the view in place like
    // someone looking around the room.
    // OrbitCamera always starts at the same yaw; turning the finished room a quarter turn makes that first view the
    // desk under the window, with the plant, the poster and the end of the sofa.
    var cloud = SplatCloud(splats: builder.splats.map(Builder.quarterTurn), center: Builder.quarterTurn(Builder.toViewer(Room.eye)),
                           radius: 2.0)
    cloud.startDistance = 0.25 / 2.0
    cloud.startPitch = 0.2
    return cloud
  }
}

// MARK: - Layout

/// Room dimensions in metres, +Y up. The room spans x and z from -half to +half; the walls' inner faces are the planes
/// x = ±half and z = ±half, and the ceiling is at wallHeight.
private enum Room {
  static let half: Float = 2.0
  static let wallHeight: Float = 2.4
  static let wallThickness: Float = 0.1
  static let slabThickness: Float = 0.12

  /// The window opening in the z = +half wall.
  static let windowX: ClosedRange<Float> = -0.5...0.6
  static let windowY: ClosedRange<Float> = 0.95...2.0

  /// Where the camera looks from: standing eye height, a little off the middle so the coffee table isn't underfoot.
  static let eye = SIMD3<Float>(0.05, 1.5, -0.15)

  /// The door in the z = -half wall.
  static let doorX: ClosedRange<Float> = 0.3...1.12
  static let doorHeight: Float = 2.05

  static let lampLight = SIMD3<Float>(1.7, 1.52, 1.7)
  /// Points toward the sun, which is outside the window wall and high up.
  static let sunDirection = simd_normalize(SIMD3<Float>(-0.3, 0.8, 1.0))
}

/// An axis-aligned box that blocks sunlight and darkens the floor beneath it.
private struct Occluder {
  var min: SIMD3<Float>
  var max: SIMD3<Float>
}

/// Colours, as display sRGB.
private enum Palette {
  static let wall = SIMD3<Float>(0.93, 0.90, 0.85)
  static let ceiling = SIMD3<Float>(0.96, 0.95, 0.93)
  static let sofa = SIMD3<Float>(0.62, 0.58, 0.52)
  static let door = SIMD3<Float>(0.56, 0.64, 0.57)
  static let wallOutside = SIMD3<Float>(0.80, 0.78, 0.75)
  static let trim = SIMD3<Float>(0.97, 0.96, 0.94)
  static let oak = SIMD3<Float>(0.74, 0.55, 0.36)
  static let oakDark = SIMD3<Float>(0.52, 0.37, 0.24)
  static let walnut = SIMD3<Float>(0.45, 0.31, 0.21)
  static let charcoal = SIMD3<Float>(0.16, 0.17, 0.19)
  static let steel = SIMD3<Float>(0.62, 0.64, 0.67)
  static let terracotta = SIMD3<Float>(0.78, 0.44, 0.30)
  static let leaf = SIMD3<Float>(0.28, 0.55, 0.30)
  static let rug = SIMD3<Float>(0.80, 0.62, 0.48)
  static let rugBorder = SIMD3<Float>(0.36, 0.42, 0.52)
  static let chair = SIMD3<Float>(0.25, 0.42, 0.55)
  static let lampShade = SIMD3<Float>(1.0, 0.90, 0.72)
  static let books: [SIMD3<Float>] = [
    SIMD3(0.70, 0.25, 0.22), SIMD3(0.22, 0.38, 0.58), SIMD3(0.90, 0.75, 0.35), SIMD3(0.30, 0.52, 0.42),
    SIMD3(0.88, 0.86, 0.80), SIMD3(0.55, 0.35, 0.55), SIMD3(0.20, 0.22, 0.26), SIMD3(0.85, 0.50, 0.30),
  ]
}

// MARK: - Builder

private struct Builder {
  var splats: [GPUSplat] = []
  var random: SeededRandom
  /// Boxes that cast sun shadows and contact shadows, filled in as furniture is built and used when it is lit.
  /// Furniture is built before anything it shadows is shaded, because every surface is shaded when it is added; the
  /// floor and rug are lit against the full list by building them through `deferred`.
  var occluders: [Occluder] = []
  /// Regions behind things hung on walls (the door, pictures, the bookshelf's back). Surfaces built with `cut` leave
  /// these out: two layers a centimetre apart would otherwise shuffle together, because Gaussians are drawn in order
  /// of their centres' depth and a large wall Gaussian's centre is often nearer the camera than a small picture one's.
  var cutouts: [Occluder] = []
  /// Added to every position written and lit, so a piece of furniture laid out for one wall can be moved to another.
  var offset = SIMD3<Float>.zero
  private var deferred: [(inout Builder) -> Void] = []

  init(seed: UInt64) {
    random = SeededRandom(seed: seed)
    splats.reserveCapacity(100_000)
  }

  static func toViewer(_ p: SIMD3<Float>) -> SIMD3<Float> { SIMD3(p.x, -p.y, p.z) }

  /// Turns a point a quarter turn about the vertical axis: x becomes z and z becomes -x.
  static func quarterTurn(_ p: SIMD3<Float>) -> SIMD3<Float> { SIMD3(p.z, p.y, -p.x) }

  /// Turns a Gaussian a quarter turn about the vertical axis, moving its centre and rotating its covariance to match.
  static func quarterTurn(_ s: GPUSplat) -> GPUSplat {
    let c = s.centerOpacity, a = s.covA, b = s.covB  // a: xx, xy, xz, yy; b: yz, zz
    return GPUSplat(
      centerOpacity: SIMD4(c.z, c.y, -c.x, c.w),
      color: s.color,
      covA: SIMD4(b.y, b.x, -a.z, a.w),
      covB: SIMD4(-a.y, a.x, 0, 0)
    )
  }

  /// Builds with every position moved by `by`.
  mutating func place(_ by: SIMD3<Float>, _ build: (inout Builder) -> Void) {
    offset = by
    build(&self)
    offset = .zero
  }

  /// Registers a region that `cut` surfaces leave out, in the same moved coordinates as the Gaussians.
  mutating func addCutout(_ lo: SIMD3<Float>, _ hi: SIMD3<Float>) {
    cutouts.append(Occluder(min: lo + offset, max: hi + offset))
  }

  private func isCut(_ point: SIMD3<Float>) -> Bool {
    let p = point + offset
    return cutouts.contains { p.x >= $0.min.x && p.x <= $0.max.x && p.y >= $0.min.y && p.y <= $0.max.y && p.z >= $0.min.z && p.z <= $0.max.z }
  }

  /// Registers a sunlight and contact-shadow blocker, in the same moved coordinates as the Gaussians.
  mutating func addOccluder(_ lo: SIMD3<Float>, _ hi: SIMD3<Float>) {
    occluders.append(Occluder(min: lo + offset, max: hi + offset))
  }

  // MARK: Writing Gaussians

  /// Adds one Gaussian. `axes` holds its local axes as columns (orthonormal) and `scale` its standard deviation
  /// along each, both in design space (+Y up).
  mutating func emit(_ position: SIMD3<Float>, axes: simd_float3x3, scale: SIMD3<Float>, colour: SIMD3<Float>, opacity: Float) {
    let m = axes * simd_float3x3(diagonal: scale)
    let c = m * m.transpose
    // Flipping Y for the viewer is the reflection F = diag(1, -1, 1); the covariance becomes F C F, which only
    // changes the sign of the terms that mix Y with another axis.
    let p = Self.toViewer(position + offset)
    let rgb = simd_clamp(colour, SIMD3(repeating: 0), SIMD3(repeating: 1))
    splats.append(GPUSplat(
      centerOpacity: SIMD4(p.x, p.y, p.z, min(max(opacity, 0.004), 0.995)),
      color: SIMD4(rgb.x, rgb.y, rgb.z, 1),
      covA: SIMD4(c[0][0], -c[0][1], c[0][2], c[1][1]),
      covB: SIMD4(-c[1][2], c[2][2], 0, 0)
    ))
  }

  /// Adds a round Gaussian with a colour used as is (no lighting), for glows and dust.
  mutating func blob(_ position: SIMD3<Float>, size: Float, colour: SIMD3<Float>, opacity: Float) {
    emit(position, axes: matrix_identity_float3x3, scale: SIMD3(repeating: size), colour: colour, opacity: opacity)
  }

  /// Fills a flat rectangle with overlapping flat Gaussians, lit for the surface normal `u × v`. `albedo` gives the
  /// base colour at a point; `emissive` skips lighting (screens, the sky, the lamp shade).
  mutating func face(
    origin: SIMD3<Float>, u: SIMD3<Float>, v: SIMD3<Float>, spacing: Float,
    opacity: Float = 0.97, emissive: Bool = false, interior: Bool = true, cut: Bool = false,
    albedo: (SIMD3<Float>, Float, Float) -> SIMD3<Float>
  ) {
    let lengthU = simd_length(u), lengthV = simd_length(v)
    guard lengthU > 1e-5, lengthV > 1e-5 else { return }
    let du = u / lengthU, dv = v / lengthV
    let normal = simd_normalize(simd_cross(du, dv))
    let countU = max(1, Int((lengthU / spacing).rounded(.up)))
    let countV = max(1, Int((lengthV / spacing).rounded(.up)))
    let stepU = lengthU / Float(countU), stepV = lengthV / Float(countV)
    let axes = simd_float3x3(columns: (du, dv, normal))
    let scale = SIMD3(stepU * 0.62, stepV * 0.62, max(min(stepU, stepV) * 0.04, 0.0012))
    for i in 0..<countU {
      for j in 0..<countV {
        let a = (Float(i) + 0.5 + (random.next() - 0.5) * 0.3) / Float(countU)
        let b = (Float(j) + 0.5 + (random.next() - 0.5) * 0.3) / Float(countV)
        let point = origin + u * a + v * b
        if cut, isCut(point) { continue }
        let base = albedo(point, a, b) * (1 + random.gaussian() * 0.012)
        let colour = emissive ? base : shade(base, at: point, normal: normal, interior: interior)
        emit(point, axes: axes, scale: scale, colour: colour, opacity: opacity)
      }
    }
  }

  /// Fills the six faces of an axis-aligned box. `skip` names faces to leave out by their outward normal.
  mutating func box(
    _ lo: SIMD3<Float>, _ hi: SIMD3<Float>, spacing: Float = 0.02, colour: SIMD3<Float>,
    skip: Set<Side> = [], occludes: Bool = false, interior: Bool = true, cut: Bool = false
  ) {
    box(lo, hi, spacing: spacing, skip: skip, occludes: occludes, interior: interior, cut: cut) { _, _, _ in colour }
  }

  enum Side { case left, right, bottom, top, back, front }

  mutating func box(
    _ lo: SIMD3<Float>, _ hi: SIMD3<Float>, spacing: Float = 0.02,
    skip: Set<Side> = [], occludes: Bool = false, interior: Bool = true, cut: Bool = false,
    albedo: (SIMD3<Float>, Float, Float) -> SIMD3<Float>
  ) {
    let size = hi - lo
    let x = SIMD3<Float>(size.x, 0, 0), y = SIMD3<Float>(0, size.y, 0), z = SIMD3<Float>(0, 0, size.z)
    // Each face is listed so that u × v points outward.
    if !skip.contains(.top) { face(origin: SIMD3(lo.x, hi.y, lo.z), u: z, v: x, spacing: spacing, interior: interior, cut: cut, albedo: albedo) }
    if !skip.contains(.bottom) { face(origin: lo, u: x, v: z, spacing: spacing, interior: interior, cut: cut, albedo: albedo) }
    if !skip.contains(.left) { face(origin: lo, u: z, v: y, spacing: spacing, interior: interior, cut: cut, albedo: albedo) }
    if !skip.contains(.right) { face(origin: SIMD3(hi.x, lo.y, lo.z), u: y, v: z, spacing: spacing, interior: interior, cut: cut, albedo: albedo) }
    if !skip.contains(.back) { face(origin: lo, u: y, v: x, spacing: spacing, interior: interior, cut: cut, albedo: albedo) }
    if !skip.contains(.front) { face(origin: SIMD3(lo.x, lo.y, hi.z), u: x, v: y, spacing: spacing, interior: interior, cut: cut, albedo: albedo) }
    if occludes { addOccluder(lo, hi) }
  }

  /// Fills the side of a vertical cylinder or truncated cone, plus its top cap when asked.
  mutating func cylinder(
    centre: SIMD3<Float>, radius: Float, topRadius: Float? = nil, height: Float, spacing: Float = 0.015,
    colour: SIMD3<Float>, top: SIMD3<Float>? = nil, emissive: Bool = false, opacity: Float = 0.97
  ) {
    let r1 = topRadius ?? radius
    let rings = max(1, Int((height / spacing).rounded(.up)))
    let around = max(6, Int((2 * .pi * max(radius, r1) / spacing).rounded(.up)))
    let stepH = height / Float(rings)
    let slope = (radius - r1) / height
    for ring in 0..<rings {
      let t = (Float(ring) + 0.5) / Float(rings)
      let r = radius + (r1 - radius) * t
      let stepA = 2 * .pi * r / Float(around)
      for k in 0..<around {
        let angle = (Float(k) + random.next() * 0.3) / Float(around) * 2 * .pi + Float(ring) * 0.5
        let radial = SIMD3<Float>(cos(angle), 0, sin(angle))
        let tangent = SIMD3<Float>(-sin(angle), 0, cos(angle))
        let normal = simd_normalize(radial + SIMD3(0, slope, 0))
        let up = simd_normalize(simd_cross(normal, tangent))
        let point = centre + radial * r + SIMD3(0, t * height, 0)
        let base = colour * (1 + random.gaussian() * 0.025)
        let lit = emissive ? base : shade(base, at: point, normal: normal)
        emit(point, axes: simd_float3x3(columns: (tangent, up, normal)),
             scale: SIMD3(stepA * 0.65, stepH * 0.65, max(spacing * 0.12, 0.0015)), colour: lit, opacity: opacity)
      }
    }
    if let top { disc(centre: centre + SIMD3(0, height, 0), radius: r1, spacing: spacing, colour: top, emissive: emissive) }
  }

  /// Fills a horizontal disc facing up.
  mutating func disc(centre: SIMD3<Float>, radius: Float, spacing: Float = 0.015, colour: SIMD3<Float>, emissive: Bool = false) {
    let rings = max(1, Int((radius / spacing).rounded(.up)))
    for ring in 0..<rings {
      let r = (Float(ring) + 0.5) / Float(rings) * radius
      let around = max(1, Int((2 * .pi * r / spacing).rounded(.up)))
      for k in 0..<around {
        let angle = (Float(k) + random.next() * 0.3) / Float(around) * 2 * .pi
        let point = centre + SIMD3(cos(angle) * r, 0, sin(angle) * r)
        let base = colour * (1 + random.gaussian() * 0.025)
        let lit = emissive ? base : shade(base, at: point, normal: SIMD3(0, 1, 0))
        emit(point, axes: simd_float3x3(columns: (SIMD3(1, 0, 0), SIMD3(0, 0, 1), SIMD3(0, 1, 0))),
             scale: SIMD3(spacing * 0.62, spacing * 0.62, 0.0015), colour: lit, opacity: 0.97)
      }
    }
  }

  // MARK: Lighting

  /// Lights a surface colour at a point. `interior` surfaces get corner darkening and contact shadows; the walls'
  /// outsides and the slab's edges only get soft ambient light.
  func shade(_ albedo: SIMD3<Float>, at local: SIMD3<Float>, normal n: SIMD3<Float>, interior: Bool = true) -> SIMD3<Float> {
    let p = local + offset
    if !interior {
      let sky = 0.70 + 0.18 * max(0, n.y)
      return albedo * sky
    }
    // Ambient light, a little cooler from above, so the tops of things read brighter than their sides.
    var light = SIMD3<Float>(0.50, 0.52, 0.56) + SIMD3<Float>(0.10, 0.10, 0.12) * max(0, n.y)

    // Sun through the window.
    let sunFacing = simd_dot(n, Room.sunDirection)
    if sunFacing > 0, sunlit(p) {
      light += SIMD3<Float>(1.0, 0.92, 0.78) * (0.80 * sunFacing)
    }

    // Soft daylight spilling from the window opening.
    let windowCentre = SIMD3<Float>(0.05, 1.45, Room.half)
    let toWindow = windowCentre - p
    let windowDistance = simd_length(toWindow)
    let windowFacing = max(0, simd_dot(n, toWindow / max(windowDistance, 1e-4)))
    light += SIMD3<Float>(0.70, 0.80, 0.95) * (0.30 * windowFacing / (1 + windowDistance * windowDistance * 0.35))

    // The floor lamp's warm pool.
    let toLamp = Room.lampLight - p
    let lampDistance = simd_length(toLamp)
    let lampFacing = max(0.15, simd_dot(n, toLamp / max(lampDistance, 1e-4)))
    light += SIMD3<Float>(1.0, 0.76, 0.48) * (0.55 * lampFacing / (1 + lampDistance * lampDistance * 1.6))

    return albedo * light * occlusion(at: p)
  }

  /// Whether sunlight reaches `p` through the window without hitting furniture.
  func sunlit(_ p: SIMD3<Float>) -> Bool {
    let l = Room.sunDirection
    guard p.z < Room.half - 0.001 else { return false }
    let t = (Room.half - p.z) / l.z
    let hit = p + l * t
    guard Room.windowX.contains(hit.x), Room.windowY.contains(hit.y) else { return false }
    for box in occluders where rayHits(box, from: p + l * 0.004, direction: l, maxT: t) { return false }
    return true
  }

  private func rayHits(_ box: Occluder, from origin: SIMD3<Float>, direction: SIMD3<Float>, maxT: Float) -> Bool {
    var near: Float = 0, far = maxT
    for axis in 0..<3 {
      let d = direction[axis]
      if abs(d) < 1e-6 {
        if origin[axis] < box.min[axis] || origin[axis] > box.max[axis] { return false }
        continue
      }
      var t0 = (box.min[axis] - origin[axis]) / d
      var t1 = (box.max[axis] - origin[axis]) / d
      if t0 > t1 { swap(&t0, &t1) }
      near = max(near, t0)
      far = min(far, t1)
      if near > far { return false }
    }
    return true
  }

  /// Darkens corners where two surfaces meet (walls, floor and ceiling), and the floor under and around furniture.
  func occlusion(at p: SIMD3<Float>) -> Float {
    let h = Room.half
    let distances = [p.y, Room.wallHeight - p.y, h - p.x, h + p.x, h - p.z, h + p.z].map { max($0, 0) }.sorted()
    var factor = 1 - 0.30 * exp(-distances[1] / 0.22)

    // Contact shadows: strongest right under a piece of furniture, fading with distance from its footprint and with
    // how high above the floor it is.
    if p.y < 0.03 {
      for box in occluders {
        let dx = max(box.min.x - p.x, 0, p.x - box.max.x)
        let dz = max(box.min.z - p.z, 0, p.z - box.max.z)
        let gap = sqrt(dx * dx + dz * dz)
        let lift = max(box.min.y, 0)
        factor *= 1 - 0.32 * exp(-gap / 0.10) * exp(-lift / 0.45)
      }
    }
    return max(factor, 0.35)
  }

  // MARK: Room

  mutating func buildRoom() {
    let h = Room.half, wt = Room.wallThickness, wh = Room.wallHeight
    let outer = h + wt
    let wall: (SIMD3<Float>, Float, Float) -> SIMD3<Float> = { _, _, _ in Palette.wall }
    let outside: (SIMD3<Float>, Float, Float) -> SIMD3<Float> = { _, _, _ in Palette.wallOutside }

    // The wood floor is built last so it is shaded against every piece of furniture's shadow.
    deferred.append { builder in
      builder.face(origin: SIMD3(-h, 0, -h), u: SIMD3(0, 0, 2 * h), v: SIMD3(2 * h, 0, 0), spacing: 0.032) { p, _, _ in
        Builder.floorBoards(at: p)
      }
    }

    // Inner wall faces, each facing into the room, built last so they can leave out the regions behind things hung
    // on them. The window wall (z = +half) is built in pieces around the opening.
    deferred.append { builder in
      builder.face(origin: SIMD3(h, 0, -h), u: SIMD3(0, 0, 2 * h), v: SIMD3(0, wh, 0), spacing: 0.042, cut: true, albedo: wall)
      builder.face(origin: SIMD3(-h, 0, -h), u: SIMD3(0, wh, 0), v: SIMD3(0, 0, 2 * h), spacing: 0.042, cut: true, albedo: wall)
      builder.face(origin: SIMD3(-h, 0, -h), u: SIMD3(2 * h, 0, 0), v: SIMD3(0, wh, 0), spacing: 0.042, cut: true, albedo: wall)
      for (lo, hi) in Self.aroundWindow(left: -h, right: h, bottom: 0, top: wh) {
        builder.face(origin: SIMD3(lo.x, lo.y, h), u: SIMD3(0, hi.y - lo.y, 0), v: SIMD3(hi.x - lo.x, 0, 0), spacing: 0.042, cut: true,
                     albedo: wall)
      }
    }

    // The outside of the box, coarser since it only shows if someone zooms out of the room: four walls, the roof and
    // the floor slab's edges and underside.
    let lift = wh + wt
    face(origin: SIMD3(outer, 0, -outer), u: SIMD3(0, lift, 0), v: SIMD3(0, 0, 2 * outer), spacing: 0.09, interior: false, albedo: outside)
    face(origin: SIMD3(-outer, 0, -outer), u: SIMD3(0, 0, 2 * outer), v: SIMD3(0, lift, 0), spacing: 0.09, interior: false, albedo: outside)
    face(origin: SIMD3(-outer, 0, -outer), u: SIMD3(0, lift, 0), v: SIMD3(2 * outer, 0, 0), spacing: 0.09, interior: false, albedo: outside)
    for (lo, hi) in Self.aroundWindow(left: -outer, right: outer, bottom: 0, top: lift) {
      face(origin: SIMD3(lo.x, lo.y, outer), u: SIMD3(hi.x - lo.x, 0, 0), v: SIMD3(0, hi.y - lo.y, 0), spacing: 0.07,
           interior: false, albedo: outside)
    }
    face(origin: SIMD3(-outer, lift, -outer), u: SIMD3(0, 0, 2 * outer), v: SIMD3(2 * outer, 0, 0), spacing: 0.09, interior: false,
         albedo: outside)
    box(SIMD3(-outer, -Room.slabThickness, -outer), SIMD3(outer, 0, outer), spacing: 0.09, colour: Palette.oakDark, skip: [.top],
        interior: false)

    // Skirting boards along every wall, with a gap for the door.
    let board: Float = 0.015, boardHeight: Float = 0.09
    box(SIMD3(h - board, 0, -h), SIMD3(h, boardHeight, h), spacing: 0.015, colour: Palette.trim, skip: [.right, .bottom])
    box(SIMD3(-h, 0, -h), SIMD3(-h + board, boardHeight, h), spacing: 0.015, colour: Palette.trim, skip: [.left, .bottom])
    box(SIMD3(-h, 0, h - board), SIMD3(h, boardHeight, h), spacing: 0.015, colour: Palette.trim, skip: [.front, .bottom])
    let doorGap = (Room.doorX.lowerBound - 0.07)...(Room.doorX.upperBound + 0.07)
    box(SIMD3(-h, 0, -h), SIMD3(doorGap.lowerBound, boardHeight, -h + board), spacing: 0.015, colour: Palette.trim, skip: [.back, .bottom])
    box(SIMD3(doorGap.upperBound, 0, -h), SIMD3(h, boardHeight, -h + board), spacing: 0.015, colour: Palette.trim, skip: [.back, .bottom])
  }

  /// The four rectangles (as lower and upper corners in x and y) that make up the window wall around the opening.
  static func aroundWindow(left: Float, right: Float, bottom: Float, top: Float) -> [(SIMD2<Float>, SIMD2<Float>)] {
    let wx = Room.windowX, wy = Room.windowY
    return [
      (SIMD2(left, bottom), SIMD2(wx.lowerBound, top)),  // left of the window
      (SIMD2(wx.upperBound, bottom), SIMD2(right, top)),  // right of the window
      (SIMD2(wx.lowerBound, bottom), SIMD2(wx.upperBound, wy.lowerBound)),  // below
      (SIMD2(wx.lowerBound, wy.upperBound), SIMD2(wx.upperBound, top)),  // above
    ]
  }

  /// Oak boards running along x, about 14 cm wide, with staggered ends and a darker seam between them.
  static func floorBoards(at p: SIMD3<Float>) -> SIMD3<Float> {
    let width: Float = 0.14
    let row = (p.z + 10) / width
    let rowIndex = floor(row)
    let lengthOffset = fract(rowIndex * 0.618) * 1.2
    let along = (p.x + 10 + lengthOffset) / 1.2
    let seamAcross = min(fract(row), 1 - fract(row)) * width
    let seamAlong = min(fract(along), 1 - fract(along)) * 1.2
    let tone = 0.92 + 0.12 * fract(sin(rowIndex * 12.9898 + floor(along) * 78.233) * 43758.547)
    let grain = 1 + 0.035 * sin(p.x * 38 + rowIndex * 2.1) * sin(p.x * 7 + rowIndex)
    var colour = Palette.oak * tone * grain
    if seamAcross < 0.006 || seamAlong < 0.006 { colour *= 0.72 }
    return colour
  }

  // MARK: Window

  mutating func buildWindow() {
    let wx = Room.windowX, wy = Room.windowY, z = Room.half
    let depth = Room.wallThickness

    // The view outside: a sky that warms toward the horizon, with a few soft clouds, just past the glass.
    face(origin: SIMD3(wx.lowerBound, wy.lowerBound, z + depth * 0.7), u: SIMD3(0, wy.upperBound - wy.lowerBound, 0),
         v: SIMD3(wx.upperBound - wx.lowerBound, 0, 0), spacing: 0.03, emissive: true) { p, _, _ in
      let t = (p.y - wy.lowerBound) / (wy.upperBound - wy.lowerBound)
      var sky = mix(SIMD3<Float>(1.0, 0.90, 0.78), SIMD3<Float>(0.55, 0.75, 0.97), t: min(1, t * 1.3))
      let cloudA = exp(-pow((p.x - 0.25) / 0.22, 2) - pow((p.y - 1.62) / 0.06, 2))
      let cloudB = exp(-pow((p.x + 0.25) / 0.16, 2) - pow((p.y - 1.80) / 0.05, 2))
      sky = mix(sky, SIMD3<Float>(1, 1, 1), t: min(1, (cloudA + cloudB) * 0.85))
      return sky
    }

    // The reveal: the inside of the opening through the wall.
    let reveal: (SIMD3<Float>, Float, Float) -> SIMD3<Float> = { _, _, _ in Palette.wall }
    face(origin: SIMD3(wx.lowerBound, wy.lowerBound, z), u: SIMD3(0, 0, depth), v: SIMD3(wx.upperBound - wx.lowerBound, 0, 0), spacing: 0.025, albedo: reveal)
    face(origin: SIMD3(wx.lowerBound, wy.upperBound, z), u: SIMD3(wx.upperBound - wx.lowerBound, 0, 0), v: SIMD3(0, 0, depth), spacing: 0.025, albedo: reveal)
    face(origin: SIMD3(wx.lowerBound, wy.lowerBound, z), u: SIMD3(0, wy.upperBound - wy.lowerBound, 0), v: SIMD3(0, 0, depth), spacing: 0.025, albedo: reveal)
    face(origin: SIMD3(wx.upperBound, wy.lowerBound, z), u: SIMD3(0, 0, depth), v: SIMD3(0, wy.upperBound - wy.lowerBound, 0), spacing: 0.025, albedo: reveal)

    // White frame and a cross of glazing bars, set halfway into the wall.
    let frameZ = z + depth * 0.45
    let bar: Float = 0.035
    let midX = (wx.lowerBound + wx.upperBound) / 2, midY = (wy.lowerBound + wy.upperBound) / 2 + 0.08
    box(SIMD3(wx.lowerBound, wy.lowerBound, frameZ), SIMD3(wx.upperBound, wy.lowerBound + bar, frameZ + 0.03), spacing: 0.012, colour: Palette.trim)
    box(SIMD3(wx.lowerBound, wy.upperBound - bar, frameZ), SIMD3(wx.upperBound, wy.upperBound, frameZ + 0.03), spacing: 0.012, colour: Palette.trim)
    box(SIMD3(wx.lowerBound, wy.lowerBound, frameZ), SIMD3(wx.lowerBound + bar, wy.upperBound, frameZ + 0.03), spacing: 0.012, colour: Palette.trim)
    box(SIMD3(wx.upperBound - bar, wy.lowerBound, frameZ), SIMD3(wx.upperBound, wy.upperBound, frameZ + 0.03), spacing: 0.012, colour: Palette.trim)
    box(SIMD3(midX - 0.012, wy.lowerBound, frameZ), SIMD3(midX + 0.012, wy.upperBound, frameZ + 0.025), spacing: 0.01, colour: Palette.trim)
    box(SIMD3(wx.lowerBound, midY - 0.012, frameZ), SIMD3(wx.upperBound, midY + 0.012, frameZ + 0.025), spacing: 0.01, colour: Palette.trim)

    // The sill, sticking out into the room.
    box(SIMD3(wx.lowerBound - 0.06, wy.lowerBound - 0.03, z - 0.06), SIMD3(wx.upperBound + 0.06, wy.lowerBound, z + depth * 0.45),
        spacing: 0.012, colour: Palette.trim)
  }

  // MARK: Desk

  mutating func buildDesk() {
    let x0: Float = -0.65, x1: Float = 0.75, z0: Float = 0.86, z1: Float = 1.47
    let topY: Float = 0.76, thickness: Float = 0.035

    // Legs and a drawer cabinet first, so the top can shade them. Everything here also shadows the floor.
    for (lx, lz) in [(x0 + 0.03, z0 + 0.03), (x0 + 0.03, z1 - 0.07), (0.30, z0 + 0.03), (0.30, z1 - 0.07)] {
      box(SIMD3(lx, 0, lz), SIMD3(lx + 0.04, topY - thickness, lz + 0.04), spacing: 0.012, colour: Palette.charcoal, skip: [.bottom], occludes: true)
    }
    let cabinetLo = SIMD3<Float>(0.32, 0, z0 + 0.02), cabinetHi = SIMD3<Float>(x1 - 0.02, topY - thickness, z1 - 0.01)
    box(cabinetLo, cabinetHi, spacing: 0.018, skip: [.bottom], occludes: true) { p, _, _ in
      // Three drawer fronts with a seam between them and a slim handle each.
      let drawer = (p.y - cabinetLo.y) / (cabinetHi.y - cabinetLo.y) * 3
      let seam = min(fract(drawer), 1 - fract(drawer))
      if p.z < cabinetLo.z + 0.002, seam < 0.03 { return Palette.walnut * 0.6 }
      if p.z < cabinetLo.z + 0.002, abs(fract(drawer) - 0.75) < 0.05, abs(p.x - (cabinetLo.x + cabinetHi.x) / 2) < 0.07 {
        return Palette.steel
      }
      return Palette.trim * 0.96
    }

    // The top, oak with a gentle grain along x.
    box(SIMD3(x0, topY - thickness, z0), SIMD3(x1, topY, z1), spacing: 0.016, occludes: true) { p, _, _ in
      Palette.oak * (1 + 0.04 * sin(p.x * 30 + sin(p.z * 9) * 2))
    }

    // Monitor: a dark body with a lit screen facing the chair, on a neck and a foot.
    let mx = 0.0 as Float, mz: Float = 1.30
    box(SIMD3(mx - 0.11, topY, mz - 0.07), SIMD3(mx + 0.11, topY + 0.012, mz + 0.07), spacing: 0.01, colour: Palette.charcoal, skip: [.bottom])
    box(SIMD3(mx - 0.02, topY + 0.012, mz + 0.02), SIMD3(mx + 0.02, topY + 0.20, mz + 0.045), spacing: 0.01, colour: Palette.charcoal)
    let screenLo = SIMD3<Float>(mx - 0.32, topY + 0.15, mz - 0.012), screenHi = SIMD3<Float>(mx + 0.32, topY + 0.52, mz + 0.012)
    box(screenLo, screenHi, spacing: 0.012, colour: Palette.charcoal, skip: [.back], occludes: true)
    let bezel: Float = 0.012
    let screenW = screenHi.x - screenLo.x - 2 * bezel, screenH = screenHi.y - screenLo.y - 2 * bezel
    face(origin: SIMD3(screenLo.x + bezel, screenLo.y + bezel, screenLo.z - 0.006), u: SIMD3(0, screenH, 0), v: SIMD3(screenW, 0, 0),
         spacing: 0.008, emissive: true) { _, a, b in Builder.screen(across: b, up: a) }

    // Keyboard and mouse.
    box(SIMD3(mx - 0.21, topY, 1.0), SIMD3(mx + 0.21, topY + 0.018, 1.13), spacing: 0.008, skip: [.bottom]) { p, _, _ in
      let keyX = fract((p.x + 1) / 0.022), keyZ = fract((p.z + 1) / 0.022)
      return (p.y > topY + 0.017 && keyX > 0.15 && keyZ > 0.15) ? Palette.trim : SIMD3(0.70, 0.71, 0.73)
    }
    box(SIMD3(0.30, topY, 1.03), SIMD3(0.36, topY + 0.022, 1.12), spacing: 0.007, colour: Palette.trim, skip: [.bottom])

    // A mug of coffee and a small succulent in a pot.
    cylinder(centre: SIMD3(-0.42, topY, 1.08), radius: 0.04, height: 0.10, spacing: 0.008, colour: SIMD3(0.92, 0.45, 0.32))
    disc(centre: SIMD3(-0.42, topY + 0.092, 1.08), radius: 0.035, spacing: 0.008, colour: SIMD3(0.30, 0.18, 0.10))
    cylinder(centre: SIMD3(-0.52, topY, 1.33), radius: 0.055, topRadius: 0.065, height: 0.08, spacing: 0.009, colour: Palette.trim,
             top: SIMD3(0.30, 0.22, 0.16))
    for k in 0..<14 {
      let angle = Float(k) * 2.4
      let tilt = 0.35 + random.next() * 0.6
      let direction = simd_normalize(SIMD3(cos(angle) * sin(tilt), cos(tilt), sin(angle) * sin(tilt)))
      leaf(base: SIMD3(-0.52, topY + 0.08, 1.33), direction: direction, length: 0.06 + random.next() * 0.03, width: 0.016,
           colour: SIMD3(0.42, 0.62, 0.42), droop: 0.2)
    }

    // A stack of two notebooks.
    box(SIMD3(-0.50, topY, 0.92), SIMD3(-0.28, topY + 0.018, 1.02), spacing: 0.008, colour: Palette.books[1], skip: [.bottom])
    box(SIMD3(-0.49, topY + 0.018, 0.93), SIMD3(-0.30, topY + 0.034, 1.01), spacing: 0.008, colour: Palette.books[2], skip: [.bottom])
  }

  /// The monitor's picture: a tiny spiral of coloured points on deep blue, a nod to the app's own splats.
  static func screen(across x: Float, up y: Float) -> SIMD3<Float> {
    let background = mix(SIMD3<Float>(0.06, 0.08, 0.20), SIMD3<Float>(0.14, 0.10, 0.32), t: y)
    let dx = (x - 0.5) * 1.7, dy = y - 0.5
    let r = sqrt(dx * dx + dy * dy)
    let angle = atan2(dy, dx)
    let arm = abs(sin(angle * 2 - r * 11))
    let glow = exp(-r * 4.5) * (0.35 + 0.65 * pow(1 - arm, 3))
    let hue = fract(angle / (2 * .pi) + r)
    let colour = SIMD3<Float>(0.5 + 0.5 * cos(6.283 * hue), 0.5 + 0.5 * cos(6.283 * (hue + 0.33)), 0.5 + 0.5 * cos(6.283 * (hue + 0.67)))
    return background + (colour * 0.7 + 0.3) * glow * 1.4
  }

  // MARK: Chair

  mutating func buildChair() {
    // Tucked in toward the desk, so it doesn't fill the foreground when the camera faces the window.
    let cx: Float = 0.05, cz: Float = 0.6
    let seatY: Float = 0.47

    // Five-star base on casters.
    for k in 0..<5 {
      let angle = Float(k) * 2 * .pi / 5 + 0.3
      let along = SIMD3<Float>(cos(angle), 0, sin(angle))
      let side = SIMD3<Float>(-sin(angle), 0, cos(angle))
      let axes = simd_float3x3(columns: (along, SIMD3(0, 1, 0), side))
      for step in 0..<14 {
        let t = (Float(step) + 0.5) / 14
        let point = SIMD3(cx, 0.075 - t * 0.02, cz) + along * (t * 0.28)
        let colour = shade(Palette.charcoal, at: point, normal: SIMD3(0, 1, 0))
        emit(point, axes: axes, scale: SIMD3(0.012, 0.012, 0.014), colour: colour, opacity: 0.97)
      }
      let wheel = SIMD3(cx, 0.025, cz) + along * 0.28
      blob(wheel, size: 0.016, colour: shade(Palette.charcoal * 0.8, at: wheel, normal: SIMD3(0, 1, 0)), opacity: 0.97)
    }
    // Gas lift.
    cylinder(centre: SIMD3(cx, 0.07, cz), radius: 0.022, height: seatY - 0.12, spacing: 0.008, colour: Palette.steel)
    addOccluder(SIMD3(cx - 0.28, 0, cz - 0.28), SIMD3(cx + 0.28, 0.09, cz + 0.28))

    // Seat and back in a soft blue fabric. The chair faces the desk (+z), so the back is on the -z side.
    box(SIMD3(cx - 0.24, seatY - 0.07, cz - 0.23), SIMD3(cx + 0.24, seatY, cz + 0.23), spacing: 0.014, colour: Palette.chair, occludes: true)
    box(SIMD3(cx - 0.03, seatY, cz - 0.27), SIMD3(cx + 0.03, seatY + 0.18, cz - 0.24), spacing: 0.01, colour: Palette.charcoal)
    box(SIMD3(cx - 0.22, seatY + 0.12, cz - 0.30), SIMD3(cx + 0.22, seatY + 0.62, cz - 0.24), spacing: 0.014, occludes: true) { p, _, _ in
      // Slightly darker vertical channels stitched into the backrest.
      let channel = abs(fract((p.x - cx) / 0.11 + 0.5) - 0.5)
      return Palette.chair * (channel < 0.04 ? 0.82 : 1)
    }
    // Armrests.
    for sideX in [cx - 0.26, cx + 0.22] {
      box(SIMD3(sideX, seatY - 0.02, cz - 0.05), SIMD3(sideX + 0.04, seatY + 0.17, cz - 0.02), spacing: 0.01, colour: Palette.charcoal)
      box(SIMD3(sideX - 0.005, seatY + 0.17, cz - 0.16), SIMD3(sideX + 0.045, seatY + 0.195, cz + 0.10), spacing: 0.01, colour: Palette.charcoal)
    }
  }

  // MARK: Bookshelf

  mutating func buildBookshelf() {
    let x0: Float = 1.17, x1: Float = 1.48, z0: Float = -0.85, z1: Float = 0.50, top: Float = 1.90
    let panel: Float = 0.025
    let shelves: [Float] = [0.06, 0.43, 0.80, 1.17, 1.54]

    // Sides and top in walnut, then the shelves. Faces against the wall are left out.
    box(SIMD3(x0, 0, z0), SIMD3(x1, top, z0 + panel), spacing: 0.02, colour: Palette.walnut, skip: [.right, .bottom], occludes: true)
    box(SIMD3(x0, 0, z1 - panel), SIMD3(x1, top, z1), spacing: 0.02, colour: Palette.walnut, skip: [.right, .bottom], occludes: true)
    box(SIMD3(x0, top - panel, z0), SIMD3(x1, top, z1), spacing: 0.02, colour: Palette.walnut, skip: [.right])
    for y in shelves {
      box(SIMD3(x0, y - panel, z0 + panel), SIMD3(x1, y, z1 - panel), spacing: 0.02, colour: Palette.walnut, skip: [.right, .back, .front])
    }
    addOccluder(SIMD3(x0, 0, z0), SIMD3(x1, top, z1))
    // A dark back panel, so the gaps between books read as shadow rather than bright wall. The wall behind it is left
    // out so the two don't shuffle together.
    addCutout(SIMD3(x1 - 0.004, 0.01, z0 + panel), SIMD3(1.5 + 0.05, top - 0.01, z1 - panel))
    face(origin: SIMD3(x1 - 0.006, 0, z0 + panel), u: SIMD3(0, 0, z1 - z0 - 2 * panel), v: SIMD3(0, top, 0), spacing: 0.025) { _, _, _ in
      Palette.walnut * 0.55
    }

    // Books standing along each shelf, with the odd one leaning, and a plant or a box on some shelves.
    for (index, y) in shelves.enumerated() {
      var z = z0 + panel + 0.01
      let end = z1 - panel - 0.01
      var ornamentAt: Float? = index == 1 ? -0.05 : (index == 3 ? 0.18 : nil)
      while z < end - 0.03 {
        if let ornament = ornamentAt, z >= ornament, z + 0.21 < end {
          ornamentAt = nil
          if index == 1 {
            cylinder(centre: SIMD3(1.32, y, z + 0.08), radius: 0.06, height: 0.10, spacing: 0.01, colour: Palette.terracotta,
                     top: SIMD3(0.30, 0.22, 0.16))
            for k in 0..<18 {
              let angle = Float(k) * 2.4
              let direction = simd_normalize(SIMD3(cos(angle) * 0.7, 0.25 + random.next() * 0.5, sin(angle) * 0.7))
              leaf(base: SIMD3(1.32, y + 0.10, z + 0.08), direction: direction, length: 0.10 + random.next() * 0.08, width: 0.02,
                   colour: Palette.leaf, droop: 0.9)
            }
          } else {
            box(SIMD3(1.22, y, z), SIMD3(1.44, y + 0.12, z + 0.18), spacing: 0.012, colour: SIMD3(0.86, 0.80, 0.70), skip: [.bottom])
          }
          z += 0.21
          continue
        }
        let width = 0.022 + random.next() * 0.028
        let height = 0.20 + random.next() * 0.12
        let depth = 0.17 + random.next() * 0.08
        let colour = Palette.books[Int(random.next() * Float(Palette.books.count)) % Palette.books.count] * (0.85 + random.next() * 0.25)
        if random.next() < 0.08, z + 0.1 < end {
          leaningBook(foot: SIMD3(x1 - 0.01 - depth, y, z), width: width, height: height, depth: depth, colour: colour)
          z += height * 0.45 + width
        } else {
          // Only the spine and the top show between tightly packed books; the sides and back are left out.
          box(SIMD3(x1 - 0.01 - depth, y, z), SIMD3(x1 - 0.01, y + height, z + width), spacing: 0.01,
              skip: [.bottom, .right, .back, .front]) { p, _, _ in
            // A pale band across the spine of some books.
            let band = abs(p.y - (y + height * 0.78)) < 0.012 && p.x < x1 - 0.012 - depth + 0.002
            return band ? mix(colour, SIMD3(0.95, 0.90, 0.75), t: 0.6) : colour
          }
          z += width + 0.002
        }
      }
    }
  }

  /// A book resting at an angle against the next one, tilted about the shelf's depth axis.
  mutating func leaningBook(foot: SIMD3<Float>, width: Float, height: Float, depth: Float, colour: SIMD3<Float>) {
    let tilt: Float = 0.45
    let up = SIMD3<Float>(0, cos(tilt), sin(tilt))
    let across = SIMD3<Float>(0, -sin(tilt), cos(tilt))
    let deep = SIMD3<Float>(1, 0, 0)
    let spacing: Float = 0.01
    let rows = Int((height / spacing).rounded(.up)), cols = Int((depth / spacing).rounded(.up))
    for face in [0, 1] {
      let offset = across * (Float(face) * width)
      let normal = face == 0 ? -across : across
      for i in 0..<rows {
        for j in 0..<cols {
          let point = foot + offset + up * ((Float(i) + 0.5) / Float(rows) * height) + deep * ((Float(j) + 0.5) / Float(cols) * depth)
          emit(point, axes: simd_float3x3(columns: (up, deep, normal)), scale: SIMD3(spacing * 0.62, spacing * 0.62, 0.0015),
               colour: shade(colour, at: point, normal: normal), opacity: 0.97)
        }
      }
    }
  }

  // MARK: Lamp

  mutating func buildLamp() {
    let base = SIMD3<Float>(Room.lampLight.x, 0, Room.lampLight.z)
    cylinder(centre: base, radius: 0.14, height: 0.025, spacing: 0.012, colour: Palette.charcoal, top: Palette.charcoal)
    cylinder(centre: base + SIMD3(0, 0.025, 0), radius: 0.012, height: 1.42, spacing: 0.008, colour: Palette.steel)
    addOccluder(base - SIMD3(0.14, 0, 0.14), base + SIMD3(0.14, 0.03, 0.14))

    // A drum shade lit from inside: its fabric glows warm, brightest near the bulb.
    let shadeBottom: Float = 1.42, shadeHeight: Float = 0.26
    cylinder(centre: base + SIMD3(0, shadeBottom, 0), radius: 0.21, topRadius: 0.15, height: shadeHeight, spacing: 0.012,
             colour: Palette.lampShade * 1.05, emissive: true, opacity: 0.93)
    // The bulb and a soft halo around the shade.
    blob(Room.lampLight, size: 0.05, colour: SIMD3(1, 0.97, 0.88), opacity: 0.95)
    for _ in 0..<70 {
      let direction = simd_normalize(SIMD3(random.gaussian(), random.gaussian() * 0.8, random.gaussian()))
      let point = Room.lampLight + direction * (0.18 + random.next() * 0.22)
      blob(point, size: 0.07 + random.next() * 0.05, colour: SIMD3(1.0, 0.82, 0.55), opacity: 0.035)
    }
  }

  // MARK: Plant

  mutating func buildPlant() {
    let centre = SIMD3<Float>(-1.12, 0, 1.12)
    cylinder(centre: centre, radius: 0.12, topRadius: 0.15, height: 0.30, spacing: 0.014, colour: Palette.terracotta, top: SIMD3(0.28, 0.20, 0.14))
    addOccluder(centre - SIMD3(0.15, 0, 0.15), centre + SIMD3(0.15, 0.3, 0.15))
    // A loose bush of long leaves on thin stems, arching out and drooping at the tips.
    for k in 0..<42 {
      let angle = Float(k) * 2.39996 + random.next() * 0.3
      let rise = 0.35 + random.next() * 0.9
      let direction = simd_normalize(SIMD3(cos(angle) * 0.55, rise, sin(angle) * 0.55))
      let start = centre + SIMD3(cos(angle) * 0.04, 0.30, sin(angle) * 0.04)
      let tone = mix(Palette.leaf, SIMD3(0.45, 0.68, 0.36), t: random.next())
      leaf(base: start, direction: direction, length: 0.30 + random.next() * 0.35, width: 0.045, colour: tone, droop: 0.9)
    }
  }

  /// A leaf: a chain of flat Gaussians along an arc that rises from `base` toward `direction` and bends down by
  /// `droop`, widest a third of the way along.
  mutating func leaf(base: SIMD3<Float>, direction: SIMD3<Float>, length: Float, width: Float, colour: SIMD3<Float>, droop: Float) {
    let steps = max(4, Int(length / 0.012))
    var previous = base
    for step in 1...steps {
      let t = Float(step) / Float(steps)
      let point = base + direction * (length * t) - SIMD3(0, droop * length * t * t * 0.6, 0)
      let tangent = simd_normalize(point - previous)
      previous = point
      var side = simd_cross(tangent, SIMD3(0, 1, 0))
      if simd_length(side) < 1e-3 { side = SIMD3(1, 0, 0) }
      side = simd_normalize(side)
      let normal = simd_normalize(simd_cross(side, tangent))
      let profile = sin(min(1, t * 1.5) * .pi * 0.5) * (1 - t * 0.85)
      let half = max(width * profile * 0.5, 0.003)
      let lit = shade(colour * (0.85 + 0.3 * t), at: point, normal: normal.y < 0 ? -normal : normal)
      emit(point, axes: simd_float3x3(columns: (tangent, side, normal)),
           scale: SIMD3(length / Float(steps) * 0.8, half, 0.0015), colour: lit, opacity: 0.95)
    }
  }

  // MARK: Poster

  mutating func buildPoster() {
    let x0: Float = -1.35, x1: Float = -0.80, y0: Float = 1.10, y1: Float = 1.78
    let z: Float = 1.5 - 0.02
    addCutout(SIMD3(x0 + 0.015, y0 + 0.015, z - 0.004), SIMD3(x1 - 0.015, y1 - 0.015, 1.5 + 0.05))
    box(SIMD3(x0, y0, z), SIMD3(x1, y1, 1.5), spacing: 0.01, colour: Palette.charcoal, skip: [.front], cut: true)
    let margin: Float = 0.025
    face(origin: SIMD3(x0 + margin, y0 + margin, z - 0.006), u: SIMD3(0, y1 - y0 - 2 * margin, 0), v: SIMD3(x1 - x0 - 2 * margin, 0, 0),
         spacing: 0.009) { _, a, b in
      // Three overlapping soft circles on cream, like a print of a few big Gaussians.
      var colour = SIMD3<Float>(0.95, 0.92, 0.85)
      let circles: [(SIMD2<Float>, Float, SIMD3<Float>)] = [
        (SIMD2(0.35, 0.62), 0.24, SIMD3(0.92, 0.42, 0.32)),
        (SIMD2(0.62, 0.45), 0.22, SIMD3(0.28, 0.48, 0.78)),
        (SIMD2(0.45, 0.30), 0.17, SIMD3(0.98, 0.78, 0.32)),
      ]
      for (centre, radius, tint) in circles {
        let d = simd_length(SIMD2(b, a) - centre)
        colour = mix(colour, tint, t: 0.85 * exp(-pow(d / radius, 4)))
      }
      return colour
    }
  }

  // MARK: Sofa

  /// A three-seat sofa along the x = -half wall, with seat cushions, two throw pillows and a canvas above it.
  mutating func buildSofa() {
    let back: Float = -1.47, front: Float = -0.66, z0: Float = -0.95, z1: Float = 0.75
    let arm: Float = 0.15, seatTop: Float = 0.42

    // Short dark legs, then the frame, arms and backrest in one fabric.
    for (lx, lz) in [(back + 0.04, z0 + 0.04), (back + 0.04, z1 - 0.07), (front - 0.07, z0 + 0.04), (front - 0.07, z1 - 0.07)] {
      box(SIMD3(lx, 0, lz), SIMD3(lx + 0.03, 0.10, lz + 0.03), spacing: 0.01, colour: Palette.walnut, skip: [.bottom])
    }
    box(SIMD3(back, 0.10, z0), SIMD3(front, seatTop - 0.08, z1), spacing: 0.02, colour: Palette.sofa * 0.92, occludes: true)
    box(SIMD3(back, seatTop - 0.08, z0), SIMD3(back + 0.2, 0.86, z1), spacing: 0.02, colour: Palette.sofa, skip: [.left], occludes: true)
    box(SIMD3(back, seatTop - 0.08, z0), SIMD3(front, 0.62, z0 + arm), spacing: 0.02, colour: Palette.sofa, occludes: true)
    box(SIMD3(back, seatTop - 0.08, z1 - arm), SIMD3(front, 0.62, z1), spacing: 0.02, colour: Palette.sofa, occludes: true)

    // Three seat cushions with a small gap between them.
    let seatZ0 = z0 + arm + 0.01, seatZ1 = z1 - arm - 0.01
    let cushion = (seatZ1 - seatZ0) / 3
    for index in 0..<3 {
      let lo = seatZ0 + Float(index) * cushion + 0.006, hi = seatZ0 + Float(index + 1) * cushion - 0.006
      box(SIMD3(back + 0.2, seatTop - 0.08, lo), SIMD3(front - 0.01, seatTop, hi), spacing: 0.016, colour: Palette.sofa * 1.04)
    }

    // Throw pillows leaning on the backrest.
    box(SIMD3(back + 0.2, seatTop, z0 + arm + 0.05), SIMD3(back + 0.33, seatTop + 0.36, z0 + arm + 0.45), spacing: 0.014,
        colour: SIMD3(0.88, 0.66, 0.28))
    box(SIMD3(back + 0.2, seatTop, z1 - arm - 0.42), SIMD3(back + 0.32, seatTop + 0.34, z1 - arm - 0.05), spacing: 0.014,
        colour: Palette.terracotta)

    // A wide canvas above the sofa: a soft landscape of hills under a warm sky.
    let canvasZ0: Float = -0.62, canvasZ1: Float = 0.42, canvasY0: Float = 1.18, canvasY1: Float = 1.78
    let wallX: Float = -1.5
    addCutout(SIMD3(wallX - 0.05, canvasY0 + 0.015, canvasZ0 + 0.015), SIMD3(wallX + 0.034, canvasY1 - 0.015, canvasZ1 - 0.015))
    box(SIMD3(wallX, canvasY0, canvasZ0), SIMD3(wallX + 0.03, canvasY1, canvasZ1), spacing: 0.012, colour: Palette.oakDark, skip: [.left],
        cut: true)
    face(origin: SIMD3(wallX + 0.038, canvasY0 + 0.02, canvasZ0 + 0.02), u: SIMD3(0, canvasY1 - canvasY0 - 0.04, 0),
         v: SIMD3(0, 0, canvasZ1 - canvasZ0 - 0.04), spacing: 0.01) { _, a, b in
      Builder.landscape(across: b, up: a)
    }
  }

  /// A simple painted landscape: sky fading to a warm horizon, a low sun, and two rolling hills.
  static func landscape(across x: Float, up y: Float) -> SIMD3<Float> {
    var colour = mix(SIMD3<Float>(0.98, 0.80, 0.62), SIMD3<Float>(0.62, 0.74, 0.88), t: min(1, max(0, (y - 0.35) * 1.6)))
    let sun = exp(-pow((x - 0.68) / 0.07, 2) - pow((y - 0.55) / 0.09, 2))
    colour = mix(colour, SIMD3<Float>(1.0, 0.93, 0.70), t: min(1, sun * 1.2))
    let farHill = 0.38 + 0.08 * sin(x * 5.0 + 1.2)
    let nearHill = 0.24 + 0.10 * sin(x * 3.2 + 3.5)
    if y < farHill { colour = SIMD3(0.47, 0.60, 0.52) * (0.9 + 0.2 * y) }
    if y < nearHill { colour = SIMD3(0.34, 0.47, 0.33) * (0.85 + 0.3 * y) }
    return colour
  }

  // MARK: Coffee table

  /// A low oak coffee table in front of the sofa, with a book and a small bowl on it.
  mutating func buildCoffeeTable() {
    let x0: Float = -0.5, x1: Float = -0.12, z0: Float = -0.5, z1: Float = 0.2, top: Float = 0.40
    for (lx, lz) in [(x0 + 0.03, z0 + 0.03), (x0 + 0.03, z1 - 0.06), (x1 - 0.06, z0 + 0.03), (x1 - 0.06, z1 - 0.06)] {
      box(SIMD3(lx, 0, lz), SIMD3(lx + 0.03, top - 0.03, lz + 0.03), spacing: 0.01, colour: Palette.charcoal, skip: [.bottom], occludes: true)
    }
    box(SIMD3(x0, top - 0.03, z0), SIMD3(x1, top, z1), spacing: 0.014, occludes: true) { p, _, _ in
      Palette.oak * (1 + 0.04 * sin(p.z * 32 + sin(p.x * 11) * 2))
    }
    box(SIMD3(-0.42, top, -0.38), SIMD3(-0.24, top + 0.03, -0.12), spacing: 0.008, colour: Palette.books[5], skip: [.bottom])
    cylinder(centre: SIMD3(-0.3, top, 0.05), radius: 0.07, topRadius: 0.09, height: 0.05, spacing: 0.009, colour: Palette.trim)
    for k in 0..<3 {
      blob(SIMD3(-0.3 + Float(k - 1) * 0.03, top + 0.05, 0.05 + Float(k % 2) * 0.02), size: 0.022,
           colour: shade(SIMD3(0.95, 0.62, 0.22), at: SIMD3(-0.3, top + 0.05, 0.05), normal: SIMD3(0, 1, 0)), opacity: 0.97)
    }
  }

  // MARK: Sideboard

  /// A low oak sideboard against the z = -half wall, with flowers in a vase and three framed pictures above it.
  mutating func buildSideboard() {
    let x0: Float = -1.38, x1: Float = -0.15, back: Float = -1.5, front: Float = -1.1, top: Float = 0.66
    for (lx, lz) in [(x0 + 0.04, back + 0.04), (x0 + 0.04, front - 0.06), (x1 - 0.06, back + 0.04), (x1 - 0.06, front - 0.06)] {
      box(SIMD3(lx, 0, lz), SIMD3(lx + 0.025, 0.14, lz + 0.025), spacing: 0.01, colour: Palette.charcoal, skip: [.bottom])
    }
    box(SIMD3(x0, 0.14, back), SIMD3(x1, top, front), spacing: 0.018, skip: [.back], occludes: true) { p, _, _ in
      // Three doors on the front, with seams between them and a short brass pull each.
      let door = (p.x - x0) / (x1 - x0) * 3
      let seam = min(fract(door), 1 - fract(door))
      if p.z > front - 0.002, p.y < top - 0.005 {
        if seam < 0.012 { return Palette.oakDark * 0.7 }
        if abs(fract(door) - 0.5) < 0.04, abs(p.y - (top - 0.09)) < 0.03 { return SIMD3(0.80, 0.66, 0.36) }
      }
      return Palette.oak * (1 + 0.04 * sin(p.x * 30))
    }

    // A tall white vase with stems and a few blooms.
    let vase = SIMD3<Float>(-1.1, top, -1.3)
    cylinder(centre: vase, radius: 0.05, topRadius: 0.04, height: 0.22, spacing: 0.009, colour: Palette.trim, top: SIMD3(0.3, 0.32, 0.28))
    for k in 0..<7 {
      let angle = Float(k) * 2.4
      let direction = simd_normalize(SIMD3(cos(angle) * 0.35, 1, sin(angle) * 0.35))
      let length: Float = 0.22 + random.next() * 0.12
      leaf(base: vase + SIMD3(0, 0.2, 0), direction: direction, length: length, width: 0.008, colour: SIMD3(0.36, 0.52, 0.30), droop: 0.15)
      let bloom = vase + SIMD3(0, 0.2, 0) + direction * length - SIMD3(0, 0.15 * length * 0.6, 0)
      let petal = [SIMD3<Float>(0.95, 0.55, 0.60), SIMD3<Float>(0.98, 0.85, 0.45), SIMD3<Float>(0.96, 0.95, 0.92)][k % 3]
      for _ in 0..<10 {
        let offset = simd_normalize(SIMD3(random.gaussian(), random.gaussian(), random.gaussian())) * 0.02
        blob(bloom + offset, size: 0.014, colour: shade(petal, at: bloom, normal: SIMD3(0, 1, 0)), opacity: 0.95)
      }
    }
    // A short stack of books lying flat.
    box(SIMD3(-0.62, top, -1.42), SIMD3(-0.34, top + 0.035, -1.2), spacing: 0.008, colour: Palette.books[0], skip: [.bottom])
    box(SIMD3(-0.6, top + 0.035, -1.41), SIMD3(-0.37, top + 0.065, -1.22), spacing: 0.008, colour: Palette.books[3], skip: [.bottom])

    // Three framed pictures above the sideboard.
    let frames: [(Float, Float, Float, Float, Int)] = [(-1.3, -1.0, 1.2, 1.6, 0), (-0.92, -0.6, 1.28, 1.52, 1), (-0.52, -0.25, 1.18, 1.62, 2)]
    for (fx0, fx1, fy0, fy1, kind) in frames {
      addCutout(SIMD3(fx0 + 0.015, fy0 + 0.015, back - 0.05), SIMD3(fx1 - 0.015, fy1 - 0.015, back + 0.022))
      box(SIMD3(fx0, fy0, back), SIMD3(fx1, fy1, back + 0.02), spacing: 0.01, colour: Palette.charcoal, skip: [.back], cut: true)
      face(origin: SIMD3(fx0 + 0.02, fy0 + 0.02, back + 0.026), u: SIMD3(fx1 - fx0 - 0.04, 0, 0), v: SIMD3(0, fy1 - fy0 - 0.04, 0),
           spacing: 0.008) { _, a, b in Builder.picture(kind, across: a, up: b) }
    }
  }

  /// Small framed pictures: a blue circle on cream, coloured stripes, and a green leaf shape.
  static func picture(_ kind: Int, across x: Float, up y: Float) -> SIMD3<Float> {
    let cream = SIMD3<Float>(0.95, 0.92, 0.85)
    switch kind {
    case 0:
      let d = simd_length(SIMD2(x - 0.5, (y - 0.55) * 0.8))
      return d < 0.26 ? SIMD3(0.24, 0.42, 0.70) : cream
    case 1:
      let band = Int(x * 5) % 5
      return [SIMD3(0.92, 0.42, 0.32), cream, SIMD3(0.98, 0.78, 0.32), cream, SIMD3(0.30, 0.52, 0.42)][band]
    default:
      let u = (x - 0.5) * 2, v = (y - 0.5) * 2
      let inside = u * u * 2.2 + (v - u * 0.3) * (v - u * 0.3) * 0.9 < 0.6
      return inside ? SIMD3(0.36, 0.58, 0.38) : cream
    }
  }

  // MARK: Door

  /// A painted door with two recessed panels, white casing and a steel handle, in the z = -half wall.
  mutating func buildDoor() {
    let x0 = Room.doorX.lowerBound, x1 = Room.doorX.upperBound, top = Room.doorHeight
    let wallZ = -Room.half
    addCutout(SIMD3(x0, 0, wallZ - 0.05), SIMD3(x1, top, wallZ + 0.008))
    face(origin: SIMD3(x0, 0, wallZ + 0.014), u: SIMD3(x1 - x0, 0, 0), v: SIMD3(0, top, 0), spacing: 0.016) { p, _, _ in
      // Two recessed panels outlined by a darker line.
      let inX = p.x > x0 + 0.1 && p.x < x1 - 0.1
      let upper = p.y > 1.12 && p.y < top - 0.12
      let lower = p.y > 0.14 && p.y < 0.98
      if inX && (upper || lower) {
        let edge = min(p.x - (x0 + 0.1), (x1 - 0.1) - p.x, upper ? min(p.y - 1.12, top - 0.12 - p.y) : min(p.y - 0.14, 0.98 - p.y))
        return Palette.door * (edge < 0.012 ? 0.8 : 0.97)
      }
      return Palette.door
    }
    // Casing around the door.
    let casing: Float = 0.06
    box(SIMD3(x0 - casing, 0, wallZ), SIMD3(x0, top + casing, wallZ + 0.02), spacing: 0.012, colour: Palette.trim, skip: [.back])
    box(SIMD3(x1, 0, wallZ), SIMD3(x1 + casing, top + casing, wallZ + 0.02), spacing: 0.012, colour: Palette.trim, skip: [.back])
    box(SIMD3(x0, top, wallZ), SIMD3(x1, top + casing, wallZ + 0.02), spacing: 0.012, colour: Palette.trim, skip: [.back])
    // Handle: a round rose and a lever.
    let handle = SIMD3<Float>(x1 - 0.08, 1.0, wallZ + 0.014)
    cylinder(centre: handle - SIMD3(0, 0.03, 0) + SIMD3(0, 0, 0.012), radius: 0.025, height: 0.06, spacing: 0.006, colour: Palette.steel)
    box(SIMD3(handle.x - 0.11, handle.y - 0.008, handle.z + 0.045), SIMD3(handle.x, handle.y + 0.008, handle.z + 0.06), spacing: 0.006,
        colour: Palette.steel)
  }

  // MARK: Ceiling

  /// A plain ceiling with a flush round light in the middle (switched off; the room is lit by daylight and the lamp).
  mutating func buildCeiling() {
    let h = Room.half, wh = Room.wallHeight
    face(origin: SIMD3(-h, wh, -h), u: SIMD3(2 * h, 0, 0), v: SIMD3(0, 0, 2 * h), spacing: 0.055) { _, _, _ in Palette.ceiling }
    // The fixture: a shallow white drum, a little cooler than the ceiling so it reads against it.
    let centre = SIMD3<Float>(0, wh - 0.06, 0)
    cylinder(centre: centre, radius: 0.2, height: 0.06, spacing: 0.012, colour: SIMD3(0.90, 0.92, 0.95))
    // Its underside, unlit so it doesn't pick up the floor-facing lighting meant for upward surfaces.
    disc(centre: centre, radius: 0.2, spacing: 0.012, colour: SIMD3(0.86, 0.88, 0.91), emissive: true)
  }

  // MARK: Rug

  mutating func buildRug() {
    // Built with the floor at the end, so the chair and desk shade it.
    deferred.append { builder in
      let x0: Float = -1.25, x1: Float = 0.95, z0: Float = -0.85, z1: Float = 1.25
      builder.face(origin: SIMD3(x0, 0.006, z0), u: SIMD3(0, 0, z1 - z0), v: SIMD3(x1 - x0, 0, 0), spacing: 0.022, opacity: 0.99) { p, _, _ in
        let edge = min(p.x - x0, x1 - p.x, p.z - z0, z1 - p.z)
        if edge < 0.06 { return Palette.rugBorder }
        if edge < 0.085 { return Palette.trim * 0.92 }
        // A soft diamond pattern in the field.
        let u = abs(fract((p.x - x0) / 0.3) - 0.5) + abs(fract((p.z - z0) / 0.3) - 0.5)
        return Palette.rug * (u < 0.18 ? 0.86 : 1)
      }
    }
    // Run the deferred floor and rug now that every piece of furniture is in `occluders`.
    let pending = deferred
    deferred = []
    for build in pending { build(&self) }
  }

  // MARK: Sunbeam

  /// A faint shaft of light from the window, with a little dust drifting in it.
  mutating func buildSunbeam() {
    let l = Room.sunDirection
    for _ in 0..<240 {
      // A random point in the window, followed back into the room along the light.
      let start = SIMD3<Float>(
        Room.windowX.lowerBound + random.next() * (Room.windowX.upperBound - Room.windowX.lowerBound),
        Room.windowY.lowerBound + random.next() * (Room.windowY.upperBound - Room.windowY.lowerBound),
        Room.half)
      let travel = random.next() * 1.6
      let point = start - l * travel
      guard point.y > 0.05, sunlit(point) else { continue }
      if random.next() < 0.9 {
        blob(point, size: 0.06 + random.next() * 0.05, colour: SIMD3(1.0, 0.95, 0.82), opacity: 0.025)
      } else {
        blob(point, size: 0.0025 + random.next() * 0.002, colour: SIMD3(1, 0.97, 0.9), opacity: 0.45)
      }
    }
  }
}

private func fract(_ value: Float) -> Float { value - floor(value) }

/// A small deterministic generator (SplitMix64), so a seed always gives the same room.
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
