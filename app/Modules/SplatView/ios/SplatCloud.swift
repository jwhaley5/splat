internal import Foundation
internal import simd

/// One Gaussian in the layout the GPU reads. The covariance is baked at load time so the vertex shader only projects it.
struct GPUSplat {
  var centerOpacity: SIMD4<Float>  // x, y, z, opacity
  var color: SIMD4<Float>  // r, g, b, unused
  var covA: SIMD4<Float>  // xx, xy, xz, yy
  var covB: SIMD4<Float>  // yz, zz, unused, unused
}

enum SplatCloudError: LocalizedError {
  case notAPly
  case unsupported(String)
  case empty

  var errorDescription: String? {
    switch self {
    case .notAPly: return "This file isn't a PLY splat."
    case .unsupported(let detail): return "This splat file isn't supported: \(detail)."
    case .empty: return "The splat file has no visible Gaussians."
    }
  }
}

/// A trained Gaussian splat read from a binary PLY (the 3D Gaussian Splatting layout: positions, `f_dc_*` colour,
/// logit opacity, log scales and a w-first quaternion, plus `f_rest_*` view-dependent colour when present).
struct SplatCloud {
  var splats: [GPUSplat]
  /// Where most of the scene is, found robustly so floaters don't drag it away.
  var center: SIMD3<Float>
  /// How far most of the scene reaches from `center`.
  var radius: Float
  /// Where the camera starts, as a fraction of `radius` and a downward tilt. Scans are viewed from inside the room;
  /// the generated studio room sets a tiny distance so the camera turns in place at eye height.
  var startDistance: Float = OrbitCamera.startDistance
  var startPitch: Float = 0.25
  /// View-dependent colour: spherical-harmonic coefficients beyond the base colour, per Gaussian and in the same
  /// order as `splats`, laid out coefficient by coefficient as r, g, b. Empty when the file has none.
  var sh: [Float16] = []
  /// Coefficients per channel in `sh`: 3, 8 or 15 for degrees 1, 2 and 3; 0 for base colour only.
  var shCoefficients = 0

  var shDegree: Int {
    switch shCoefficients {
    case 3: return 1
    case 8: return 2
    case 15: return 3
    default: return 0
    }
  }

  private static let shDC: Float = 0.28209479177387814
  private static let required = [
    "x", "y", "z", "f_dc_0", "f_dc_1", "f_dc_2", "opacity",
    "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3",
  ]

  private struct Header {
    var vertexCount: Int
    var stride: Int
    var offsets: [String: Int]
    var dataStart: Int
  }

  /// More than this cannot be drawn on a phone and would exhaust memory while loading.
  static let maxSplats = 4_000_000

  static func load(from url: URL) throws -> SplatCloud {
    let data = try Data(contentsOf: url, options: .alwaysMapped)
    // Recognised by content, so a cached file's name does not matter.
    if SplatSPZ.isSPZ(data) { return try SplatSPZ.load(data) }
    let header = try parseHeader(data)
    let count = header.vertexCount
    guard count <= maxSplats else { throw SplatCloudError.unsupported("it has too many Gaussians (\(count))") }
    let (bytes, overflow) = count.multipliedReportingOverflow(by: header.stride)
    guard !overflow, data.count - header.dataStart >= bytes else {
      throw SplatCloudError.unsupported("the file is truncated")
    }
    let offsets = try required.map { name -> Int in
      guard let offset = header.offsets[name] else { throw SplatCloudError.unsupported("missing \(name)") }
      return offset
    }
    // View-dependent colour is optional: f_rest_0... hold all red coefficients, then green, then blue.
    var restCount = 0
    while header.offsets["f_rest_\(restCount)"] != nil { restCount += 1 }
    let coefficients = [9, 24, 45].contains(restCount) ? restCount / 3 : 0
    let restOffsets = (0..<(coefficients * 3)).compactMap { header.offsets["f_rest_\($0)"] }
    let shStride = coefficients * 3
    let shOutput = UnsafeMutablePointer<Float16>.allocate(capacity: max(1, count * shStride))
    defer { shOutput.deallocate() }

    let output = UnsafeMutablePointer<GPUSplat>.allocate(capacity: count)
    defer { output.deallocate() }
    let valid = UnsafeMutablePointer<Bool>.allocate(capacity: count)
    defer { valid.deallocate() }

    data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
      let base = raw.baseAddress!.advanced(by: header.dataStart)
      let chunks = max(1, min(64, count / 4096))
      DispatchQueue.concurrentPerform(iterations: chunks) { chunk in
        let lower = count * chunk / chunks
        let upper = count * (chunk + 1) / chunks
        var values = [Float](repeating: 0, count: offsets.count)
        for index in lower..<upper {
          let row = base.advanced(by: index * header.stride)
          for (slot, offset) in offsets.enumerated() {
            values[slot] = row.loadUnaligned(fromByteOffset: offset, as: Float.self)
          }
          if let splat = makeSplat(values) {
            output[index] = splat
            valid[index] = true
            // Reorder from the file's channel-major layout to coefficient-major r, g, b for the shader.
            let target = shOutput.advanced(by: index * shStride)
            for k in 0..<coefficients {
              for channel in 0..<3 {
                let value = row.loadUnaligned(fromByteOffset: restOffsets[channel * coefficients + k], as: Float.self)
                target[k * 3 + channel] = Float16(value.isFinite ? value : 0)
              }
            }
          } else {
            valid[index] = false
          }
        }
      }
    }

    var splats: [GPUSplat] = []
    splats.reserveCapacity(count)
    var sh: [Float16] = []
    sh.reserveCapacity(count * shStride)
    for index in 0..<count where valid[index] {
      splats.append(output[index])
      if shStride > 0 {
        sh.append(contentsOf: UnsafeBufferPointer(start: shOutput.advanced(by: index * shStride), count: shStride))
      }
    }
    guard !splats.isEmpty else { throw SplatCloudError.empty }
    let (center, radius) = robustBounds(splats)
    var cloud = SplatCloud(splats: splats, center: center, radius: radius)
    cloud.sh = sh
    cloud.shCoefficients = coefficients
    return cloud
  }

  static func makeSplat(_ v: [Float]) -> GPUSplat? {
    // v: x y z dc0 dc1 dc2 opacity s0 s1 s2 q0 q1 q2 q3
    for value in v where !value.isFinite { return nil }
    let opacity = 1.0 / (1.0 + exp(-v[6]))
    if opacity < 1.0 / 255.0 { return nil }
    let scale = SIMD3<Float>(exp(min(v[7], 10)), exp(min(v[8], 10)), exp(min(v[9], 10)))
    var q = SIMD4<Float>(v[10], v[11], v[12], v[13])
    let length = simd_length(q)
    if length < 1e-8 { return nil }
    q /= length
    let (w, x, y, z) = (q.x, q.y, q.z, q.w)
    // Rotation columns scaled by the Gaussian's size: covariance = M * M^T.
    let r0 = SIMD3<Float>(1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)) * scale.x
    let r1 = SIMD3<Float>(2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)) * scale.y
    let r2 = SIMD3<Float>(2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)) * scale.z
    let xx = r0.x * r0.x + r1.x * r1.x + r2.x * r2.x
    let xy = r0.x * r0.y + r1.x * r1.y + r2.x * r2.y
    let xz = r0.x * r0.z + r1.x * r1.z + r2.x * r2.z
    let yy = r0.y * r0.y + r1.y * r1.y + r2.y * r2.y
    let yz = r0.y * r0.z + r1.y * r1.z + r2.y * r2.z
    let zz = r0.z * r0.z + r1.z * r1.z + r2.z * r2.z
    // Unclamped: the shader adds the view-dependent colour first and clamps the sum, as 3DGS does.
    func channel(_ dc: Float) -> Float { 0.5 + shDC * dc }
    return GPUSplat(
      centerOpacity: SIMD4(v[0], v[1], v[2], opacity),
      color: SIMD4(channel(v[3]), channel(v[4]), channel(v[5]), 1),
      covA: SIMD4(xx, xy, xz, yy),
      covB: SIMD4(yz, zz, 0, 0)
    )
  }

  static func robustBounds(_ splats: [GPUSplat]) -> (SIMD3<Float>, Float) {
    let step = max(1, splats.count / 20_000)
    let sample = stride(from: 0, to: splats.count, by: step).map {
      SIMD3<Float>(splats[$0].centerOpacity.x, splats[$0].centerOpacity.y, splats[$0].centerOpacity.z)
    }
    func median(_ axis: Int) -> Float {
      let sorted = sample.map { $0[axis] }.sorted()
      return sorted[sorted.count / 2]
    }
    let center = SIMD3<Float>(median(0), median(1), median(2))
    let distances = sample.map { simd_length($0 - center) }.sorted()
    let radius = max(distances[Int(Double(distances.count - 1) * 0.9)], 1e-3)
    return (center, radius)
  }

  private static func parseHeader(_ data: Data) throws -> Header {
    // The marker starts a line, so a comment that happens to contain the words does not end the header early.
    guard let marker = "\nend_header".data(using: .ascii),
      let found = data.range(of: marker, options: [], in: 0..<min(data.count, 1 << 16))
    else { throw SplatCloudError.notAPly }
    var dataStart = found.upperBound
    if dataStart < data.count, data[dataStart] == 0x0D { dataStart += 1 }
    if dataStart < data.count, data[dataStart] == 0x0A { dataStart += 1 }
    // Latin-1 accepts every byte, so non-ASCII text in a comment cannot make a good file look broken.
    guard let text = String(data: data[0..<found.lowerBound], encoding: .isoLatin1) else { throw SplatCloudError.notAPly }
    let lines = text.split(whereSeparator: \.isNewline).map { $0.split(separator: " ").map(String.init) }
    guard lines.first == ["ply"] else { throw SplatCloudError.notAPly }
    guard lines.contains(["format", "binary_little_endian", "1.0"]) else {
      throw SplatCloudError.unsupported("only binary little-endian PLY files are read")
    }

    var vertexCount = 0
    var inVertex = false
    var seenVertex = false
    var stride = 0
    var offsets: [String: Int] = [:]
    var nonFloat = Set<String>()
    let sizes = [
      "float": 4, "float32": 4, "double": 8, "float64": 8, "uchar": 1, "uint8": 1, "char": 1, "int8": 1,
      "short": 2, "int16": 2, "ushort": 2, "uint16": 2, "int": 4, "int32": 4, "uint": 4, "uint32": 4,
    ]
    for line in lines {
      if line.first == "element", line.count == 3 {
        inVertex = line[1] == "vertex"
        if inVertex {
          vertexCount = Int(line[2]) ?? 0
          seenVertex = true
        } else if !seenVertex {
          throw SplatCloudError.unsupported("data before the vertices")
        }
      } else if line.first == "property", inVertex {
        guard line.count == 3, let size = sizes[line[1]] else { throw SplatCloudError.unsupported("a property type") }
        if line[1] == "float" || line[1] == "float32" { offsets[line[2]] = stride } else { nonFloat.insert(line[2]) }
        stride += size
      }
    }
    guard vertexCount > 0, stride > 0 else { throw SplatCloudError.empty }
    if let wrong = required.first(where: { nonFloat.contains($0) }) {
      throw SplatCloudError.unsupported("\(wrong) is not a 32-bit float")
    }
    return Header(vertexCount: vertexCount, stride: stride, offsets: offsets, dataStart: dataStart)
  }
}
