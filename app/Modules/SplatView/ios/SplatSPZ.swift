internal import Foundation
internal import simd

/// Reads Niantic's compact SPZ splat format (versions 2 and 3): a gzip file of quantized arrays, roughly 10x smaller
/// than a PLY. Produced by tools such as World Labs, Scaniverse and SuperSplat.
///
/// SPZ keeps its scene in the OpenGL convention (x right, y up, z back); the viewer and the training use the 3DGS
/// one (x right, y down, z forward), so y and z are negated, which is a half turn about x for rotations and a sign
/// change for the spherical-harmonic terms odd in y plus z.
enum SplatSPZ {
  static let gzipMagic: [UInt8] = [0x1F, 0x8B]
  private static let magic: UInt32 = 0x5053_474E  // "NGSP"
  private static let colorScale: Float = 0.15

  static func isSPZ(_ data: Data) -> Bool { data.count > 2 && data.prefix(2).elementsEqual(gzipMagic) }

  static func load(_ compressed: Data) throws -> SplatCloud {
    let data = try gunzip(compressed)
    guard data.count >= 16 else { throw SplatCloudError.unsupported("the SPZ file is truncated") }
    let magic = data.loadLE(UInt32.self, at: 0)
    let version = data.loadLE(UInt32.self, at: 4)
    let count = Int(data.loadLE(UInt32.self, at: 8))
    let degree = Int(data[12])
    let fractionalBits = Int(data[13])
    guard magic == Self.magic else { throw SplatCloudError.notAPly }
    guard version == 2 || version == 3 else { throw SplatCloudError.unsupported("SPZ version \(version)") }
    guard count > 0 else { throw SplatCloudError.empty }
    guard count <= SplatCloud.maxSplats else {
      throw SplatCloudError.unsupported("it has too many Gaussians (\(count))")
    }
    guard (0...3).contains(degree) else { throw SplatCloudError.unsupported("SH degree \(degree)") }
    let coefficients = [0, 3, 8, 15][degree]
    let rotationBytes = version == 3 ? 4 : 3

    // The arrays follow the header in this order, each covering every Gaussian.
    let positions = 16
    let alphas = positions + count * 9
    let colors = alphas + count
    let scales = colors + count * 3
    let rotations = scales + count * 3
    let harmonics = rotations + count * rotationBytes
    guard data.count >= harmonics + count * coefficients * 3 else {
      throw SplatCloudError.unsupported("the SPZ file is truncated")
    }

    let scale = 1 / Float(1 << fractionalBits)
    let output = UnsafeMutablePointer<GPUSplat>.allocate(capacity: count)
    defer { output.deallocate() }
    let valid = UnsafeMutablePointer<Bool>.allocate(capacity: count)
    defer { valid.deallocate() }
    let shStride = coefficients * 3
    let shOutput = UnsafeMutablePointer<Float16>.allocate(capacity: max(1, count * shStride))
    defer { shOutput.deallocate() }
    // Sign of each spherical-harmonic term when y and z are negated (3DGS basis order).
    let shSign: [Float] = [-1, -1, 1, -1, 1, 1, -1, 1, -1, 1, -1, -1, 1, -1, 1]

    data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
      let bytes = raw.bindMemory(to: UInt8.self).baseAddress!
      let chunks = max(1, min(64, count / 4096))
      DispatchQueue.concurrentPerform(iterations: chunks) { chunk in
        var values = [Float](repeating: 0, count: 14)
        for index in (count * chunk / chunks)..<(count * (chunk + 1) / chunks) {
          // Positions: 24-bit signed fixed point.
          for axis in 0..<3 {
            let at = positions + index * 9 + axis * 3
            var fixed = Int32(bytes[at]) | Int32(bytes[at + 1]) << 8 | Int32(bytes[at + 2]) << 16
            if fixed & 0x80_0000 != 0 { fixed |= ~0xFF_FFFF }
            values[axis] = Float(fixed) * scale * (axis == 0 ? 1 : -1)
          }
          for channel in 0..<3 {
            values[3 + channel] = (Float(bytes[colors + index * 3 + channel]) / 255 - 0.5) / Self.colorScale
            values[7 + channel] = Float(bytes[scales + index * 3 + channel]) / 16 - 10
          }
          let alpha = min(max(Float(bytes[alphas + index]) / 255, 1e-4), 1 - 1e-4)
          values[6] = log(alpha / (1 - alpha))
          var q = rotation(bytes, at: rotations + index * rotationBytes, version: version)
          q = SIMD4(q.x, q.y, -q.z, -q.w)  // (w, x, y, z): a half turn about x negates y and z
          values[10] = q.x
          values[11] = q.y
          values[12] = q.z
          values[13] = q.w
          if let splat = SplatCloud.makeSplat(values) {
            output[index] = splat
            valid[index] = true
            let target = shOutput.advanced(by: index * shStride)
            for k in 0..<coefficients {
              for channel in 0..<3 {
                let byte = bytes[harmonics + (index * coefficients + k) * 3 + channel]
                target[k * 3 + channel] = Float16((Float(byte) - 128) / 128 * shSign[k])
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
    let (center, radius) = SplatCloud.robustBounds(splats)
    var cloud = SplatCloud(splats: splats, center: center, radius: radius)
    cloud.sh = sh
    cloud.shCoefficients = coefficients
    return cloud
  }

  /// A w-first unit quaternion. Version 2 stores x, y, z as signed bytes with w >= 0 implied; version 3 stores the
  /// three smallest components at 9 bits and a 2-bit index of the largest.
  private static func rotation(_ bytes: UnsafePointer<UInt8>, at offset: Int, version: UInt32) -> SIMD4<Float> {
    if version == 2 {
      let x = Float(bytes[offset]) / 127.5 - 1
      let y = Float(bytes[offset + 1]) / 127.5 - 1
      let z = Float(bytes[offset + 2]) / 127.5 - 1
      return SIMD4(sqrt(max(0, 1 - x * x - y * y - z * z)), x, y, z)
    }
    var packed = UInt32(bytes[offset]) | UInt32(bytes[offset + 1]) << 8 | UInt32(bytes[offset + 2]) << 16
      | UInt32(bytes[offset + 3]) << 24
    let largest = Int(packed >> 30)
    var xyzw = [Float](repeating: 0, count: 4)  // x, y, z, w
    var sumSquares: Float = 0
    for component in stride(from: 3, through: 0, by: -1) where component != largest {
      let magnitude = Float(packed & 0x1FF) / 511 * Float(0.5).squareRoot()
      let negative = (packed >> 9) & 1 == 1
      packed >>= 10
      xyzw[component] = negative ? -magnitude : magnitude
      sumSquares += magnitude * magnitude
    }
    xyzw[largest] = sqrt(max(0, 1 - sumSquares))
    return SIMD4(xyzw[3], xyzw[0], xyzw[1], xyzw[2])
  }

  /// Inflates a gzip file: skips its header, then decodes the raw DEFLATE stream.
  private static func gunzip(_ data: Data) throws -> Data {
    guard data.count > 18, isSPZ(data), data[2] == 8 else { throw SplatCloudError.notAPly }
    let flags = data[3]
    var offset = 10
    if flags & 0x04 != 0, data.count > offset + 2 {
      offset += 2 + Int(data[offset]) | Int(data[offset + 1]) << 8
    }
    for flag in [UInt8(0x08), 0x10] where flags & flag != 0 {  // file name, comment: zero-terminated
      while offset < data.count, data[offset] != 0 { offset += 1 }
      offset += 1
    }
    if flags & 0x02 != 0 { offset += 2 }
    guard offset < data.count - 8 else { throw SplatCloudError.unsupported("the SPZ file is truncated") }
    let deflate = data.subdata(in: offset..<(data.count - 8))
    do {
      return try (deflate as NSData).decompressed(using: .zlib) as Data
    } catch {
      throw SplatCloudError.unsupported("the SPZ file could not be decompressed")
    }
  }
}

private extension Data {
  func loadLE<T: FixedWidthInteger>(_ type: T.Type, at offset: Int) -> T {
    var value: T = 0
    _ = Swift.withUnsafeMutableBytes(of: &value) { copyBytes(to: $0, from: (startIndex + offset)..<(startIndex + offset + MemoryLayout<T>.size)) }
    return T(littleEndian: value)
  }
}
