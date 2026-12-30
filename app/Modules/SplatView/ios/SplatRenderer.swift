internal import Foundation
internal import Metal
internal import simd

struct SplatUniforms {
  var view: simd_float4x4
  var projection: SIMD4<Float>  // focal x, focal y, width, height (pixels)
  var clip: SIMD4<Float>  // near plane, spherical-harmonic degree, coefficients per channel, scatter (0 to 1)
  var eye: SIMD4<Float>  // camera position in the splat's world, for view-dependent colour; w is the scene radius
}

enum SplatRendererError: LocalizedError {
  case noGPU
  case shader(String)

  var errorDescription: String? {
    switch self {
    case .noGPU: return "This device can't render splats."
    case .shader(let message): return "The splat renderer failed to start: \(message)"
    }
  }
}

/// Draws a Gaussian splat as depth-sorted, alpha-blended screen-space ellipses.
///
/// The covariance is projected per Gaussian in the vertex shader (EWA splatting), and the colour is evaluated from the
/// trained spherical harmonics for the direction the camera sees each Gaussian from, as the training renderer does. Back-to-front order comes from a
/// CPU counting sort that runs off the main thread whenever the camera has moved enough to matter; the last finished
/// order is drawn in the meantime.
final class SplatRenderer {
  let device: MTLDevice
  var camera = OrbitCamera(target: .zero, radius: 1)
  var onOrderChanged: (() -> Void)?
  private(set) var count = 0
  private(set) var radius: Float = 1
  var hasCloud: Bool { count > 0 }
  /// How far the Gaussians are flung from their places, from 0 (the scene as trained) to 1 (a cloud of sparks
  /// around it). Each Gaussian follows on its own schedule, so the cloud flows in and out rather than as one.
  var scatter: Float = 0
  /// A sample of the cloud's clearly visible Gaussians, for finding the surface under the fingers while flying.
  private var surfaceSample: [SIMD3<Float>] = []

  private let pipeline: MTLRenderPipelineState
  private var splatBuffer: MTLBuffer?
  /// Half-precision view-dependent colour, or a tiny placeholder when the splat has none.
  private var shBuffer: MTLBuffer?
  private var shDegree = 0
  private var shCoefficients = 0
  private var orderBuffers: [MTLBuffer] = []
  private static let slotCount = 4
  private var published = -1
  private var sorting = false
  private var generation = 0  // bumped when the cloud changes, so a sort for the old one is discarded
  private var inUse = [Int](repeating: 0, count: SplatRenderer.slotCount)  // frames still reading each order buffer
  private var sortedEye = SIMD3<Float>(repeating: .infinity)
  private var sortedForward = SIMD3<Float>(0, 0, 1)
  private let sortQueue = DispatchQueue(label: "splat-studio.splat-sort", qos: .userInitiated)

  init(device: MTLDevice, pixelFormat: MTLPixelFormat) throws {
    self.device = device
    let library: MTLLibrary
    do {
      library = try device.makeLibrary(source: Self.shaderSource, options: nil)
    } catch {
      throw SplatRendererError.shader(error.localizedDescription)
    }
    let descriptor = MTLRenderPipelineDescriptor()
    descriptor.vertexFunction = library.makeFunction(name: "splat_vertex")
    descriptor.fragmentFunction = library.makeFunction(name: "splat_fragment")
    let attachment = descriptor.colorAttachments[0]!
    attachment.pixelFormat = pixelFormat
    attachment.isBlendingEnabled = true
    attachment.rgbBlendOperation = .add
    attachment.alphaBlendOperation = .add
    attachment.sourceRGBBlendFactor = .one
    attachment.sourceAlphaBlendFactor = .one
    attachment.destinationRGBBlendFactor = .oneMinusSourceAlpha
    attachment.destinationAlphaBlendFactor = .oneMinusSourceAlpha
    do {
      pipeline = try device.makeRenderPipelineState(descriptor: descriptor)
    } catch {
      throw SplatRendererError.shader(error.localizedDescription)
    }
  }

  func setCloud(_ cloud: SplatCloud) throws {
    let length = cloud.splats.count * MemoryLayout<GPUSplat>.stride
    guard length <= device.maxBufferLength else {
      throw SplatRendererError.shader("this splat has too many Gaussians (\(cloud.splats.count)) for this device")
    }
    guard let splats = cloud.splats.withUnsafeBytes({ device.makeBuffer(bytes: $0.baseAddress!, length: length, options: .storageModeShared) }) else {
      throw SplatRendererError.shader("not enough memory for \(cloud.splats.count) Gaussians")
    }
    let orderLength = cloud.splats.count * MemoryLayout<UInt32>.stride
    let orders = (0..<Self.slotCount).compactMap { _ in device.makeBuffer(length: orderLength, options: .storageModeShared) }
    guard orders.count == Self.slotCount else { throw SplatRendererError.shader("not enough memory to sort the Gaussians") }
    let shLength = cloud.sh.count * MemoryLayout<Float16>.stride
    let sh: MTLBuffer?
    if shLength > 0, shLength <= device.maxBufferLength {
      sh = cloud.sh.withUnsafeBytes { device.makeBuffer(bytes: $0.baseAddress!, length: shLength, options: .storageModeShared) }
    } else {
      sh = device.makeBuffer(length: 16, options: .storageModeShared)
    }
    guard let sh else { throw SplatRendererError.shader("not enough memory for the view-dependent colour") }
    let hasSH = shLength > 0 && sh.length >= shLength
    splatBuffer = splats
    shBuffer = sh
    shDegree = hasSH ? cloud.shDegree : 0
    shCoefficients = hasSH ? cloud.shCoefficients : 0
    orderBuffers = orders
    count = cloud.splats.count
    radius = cloud.radius
    camera = OrbitCamera(target: cloud.center, radius: cloud.radius, distance: cloud.startDistance, pitch: cloud.startPitch)
    let step = max(1, cloud.splats.count / 30_000)
    surfaceSample = stride(from: 0, to: cloud.splats.count, by: step).compactMap { index in
      let c = cloud.splats[index].centerOpacity
      return c.w > 0.5 ? SIMD3(c.x, c.y, c.z) : nil
    }
    published = -1
    inUse = [Int](repeating: 0, count: Self.slotCount)
    generation += 1
    sorting = false
    sortedEye = SIMD3<Float>(repeating: .infinity)
    updateOrder(force: true)
  }

  /// Distance from `origin` along `direction` to the nearest visible surface, or nil when nothing is in the way.
  /// A sampled Gaussian counts when it lies within a narrow cone around the ray.
  func surfaceDistance(from origin: SIMD3<Float>, along direction: SIMD3<Float>) -> Float? {
    let width = radius * 0.03
    var nearest = Float.infinity
    for point in surfaceSample {
      let offset = point - origin
      let along = simd_dot(offset, direction)
      guard along > 0, along < nearest else { continue }
      let across = simd_length_squared(offset - direction * along)
      let reach = width + along * 0.02
      if across < reach * reach { nearest = along }
    }
    return nearest.isFinite ? nearest : nil
  }

  /// Sorts for the current camera when it has moved enough since the last sort, unless a sort is already running.
  func updateOrder(force: Bool = false) {
    guard count > 0, !sorting, let splats = splatBuffer else { return }
    let eye = camera.eye
    let forward = camera.forward
    if !force && simd_dot(forward, sortedForward) > 0.9995 && simd_length(eye - sortedEye) < camera.distance * 0.01 {
      return
    }
    // Reuse only a buffer no frame is still reading. If every one is busy, a finishing frame calls this again.
    guard let slot = (0..<Self.slotCount).first(where: { $0 != published && inUse[$0] == 0 }) else { return }
    sorting = true
    let target = orderBuffers[slot]
    let total = count
    let far = farLimit
    let wanted = generation
    sortQueue.async { [weak self] in
      Self.sort(splats: splats, count: total, eye: eye, forward: forward, farLimit: far, into: target)
      DispatchQueue.main.async {
        guard let self, self.generation == wanted else { return }
        self.published = slot
        self.sortedEye = eye
        self.sortedForward = forward
        self.sorting = false
        self.onOrderChanged?()
        self.updateOrder()
      }
    }
  }

  /// Farthest depth that still gets its own sort resolution. A floater far beyond the scene would otherwise
  /// stretch the range and squeeze the whole scene into a few buckets.
  private var farLimit: Float { camera.distance + camera.sceneRadius * 4 }

  /// Sorts on the calling thread. Used by tests that need the first frame to be complete.
  func sortNow() {
    guard count > 0, let splats = splatBuffer else { return }
    let slot = (published + 1) % Self.slotCount
    Self.sort(splats: splats, count: count, eye: camera.eye, forward: camera.forward, farLimit: farLimit, into: orderBuffers[slot])
    published = slot
    sortedEye = camera.eye
    sortedForward = camera.forward
  }

  /// Draws with the latest finished order and returns the order buffer it reads, which stays reserved until the
  /// caller passes it to `release` when the frame has finished on the GPU.
  @discardableResult
  func encode(_ encoder: MTLRenderCommandEncoder, size: CGSize) -> Int? {
    guard count > 0, published >= 0, let splats = splatBuffer, let sh = shBuffer, size.width > 0, size.height > 0 else { return nil }
    let focal = Float(size.height) * 0.5 / tan(OrbitCamera.verticalFieldOfView * 0.5)
    var uniforms = SplatUniforms(
      view: camera.viewMatrix,
      projection: SIMD4(focal, focal, Float(size.width), Float(size.height)),
      clip: SIMD4(camera.nearPlane, Float(shDegree), Float(shCoefficients), min(max(scatter, 0), 1)),
      eye: SIMD4(camera.eye, radius)
    )
    encoder.setRenderPipelineState(pipeline)
    encoder.setVertexBuffer(splats, offset: 0, index: 0)
    encoder.setVertexBuffer(orderBuffers[published], offset: 0, index: 1)
    encoder.setVertexBytes(&uniforms, length: MemoryLayout<SplatUniforms>.stride, index: 2)
    encoder.setVertexBuffer(sh, offset: 0, index: 3)
    encoder.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: count)
    inUse[published] += 1
    return published
  }

  /// Main thread. Frees an order buffer once the GPU is done with the frame that used it.
  func release(slot: Int, generation frame: Int) {
    guard frame == generation, inUse.indices.contains(slot), inUse[slot] > 0 else { return }
    inUse[slot] -= 1
    updateOrder()
  }

  var currentGeneration: Int { generation }

  /// Writes splat indices into `target`, farthest from the camera first.
  private static func sort(splats: MTLBuffer, count: Int, eye: SIMD3<Float>, forward: SIMD3<Float>, farLimit: Float, into target: MTLBuffer) {
    let items = splats.contents().bindMemory(to: GPUSplat.self, capacity: count)
    let order = target.contents().bindMemory(to: UInt32.self, capacity: count)
    let depths = UnsafeMutablePointer<Float>.allocate(capacity: count)
    let keys = UnsafeMutablePointer<UInt16>.allocate(capacity: count)
    defer {
      depths.deallocate()
      keys.deallocate()
    }
    var farthest: Float = 1e-6
    for index in 0..<count {
      let c = items[index].centerOpacity
      var depth = (c.x - eye.x) * forward.x + (c.y - eye.y) * forward.y + (c.z - eye.z) * forward.z
      if !depth.isFinite { depth = 0 }
      depths[index] = depth
      if depth > farthest { farthest = depth }
    }
    farthest = max(min(farthest, farLimit), 1e-6)
    let buckets = 65536
    var histogram = [Int](repeating: 0, count: buckets)
    let scale = Float(buckets - 1) / farthest
    for index in 0..<count {
      let key = UInt16(min(max(depths[index] * scale, 0), Float(buckets - 1)))
      keys[index] = key
      histogram[Int(key)] += 1
    }
    var offset = 0
    for bucket in stride(from: buckets - 1, through: 0, by: -1) {
      let size = histogram[bucket]
      histogram[bucket] = offset
      offset += size
    }
    for index in 0..<count {
      let key = Int(keys[index])
      order[histogram[key]] = UInt32(index)
      histogram[key] += 1
    }
  }

  static let shaderSource = """
    #include <metal_stdlib>
    using namespace metal;

    struct Splat {
      float4 centerOpacity;
      float4 color;
      float4 covA;
      float4 covB;
    };

    struct Uniforms {
      float4x4 view;
      float4 projection;
      float4 clip;
      float4 eye;
    };

    // Real spherical-harmonic basis up to degree 3, with the constants and sign conventions of 3D Gaussian
    // Splatting and gsplat, which trained the splats. `rest` holds coefficients 1... as r, g, b.
    float3 sh_colour(float3 base, float3 dir, device const half *rest, int degree) {
      float3 c = base;
      if (degree < 1) { return c; }
      float x = dir.x, y = dir.y, z = dir.z;
      #define K(i) float3(rest[(i) * 3], rest[(i) * 3 + 1], rest[(i) * 3 + 2])
      const float C1 = 0.4886025119029199;
      c += -C1 * y * K(0) + C1 * z * K(1) - C1 * x * K(2);
      if (degree < 2) { return c; }
      float xx = x * x, yy = y * y, zz = z * z, xy = x * y, yz = y * z, xz = x * z;
      c += 1.0925484305920792 * xy * K(3)
        + -1.0925484305920792 * yz * K(4)
        + 0.31539156525252005 * (2.0 * zz - xx - yy) * K(5)
        + -1.0925484305920792 * xz * K(6)
        + 0.5462742152960396 * (xx - yy) * K(7);
      if (degree < 3) { return c; }
      c += -0.5900435899266435 * y * (3.0 * xx - yy) * K(8)
        + 2.890611442640554 * xy * z * K(9)
        + -0.4570457994644658 * y * (4.0 * zz - xx - yy) * K(10)
        + 0.3731763325901154 * z * (2.0 * zz - 3.0 * xx - 3.0 * yy) * K(11)
        + -0.4570457994644658 * x * (4.0 * zz - xx - yy) * K(12)
        + 1.445305721320277 * z * (xx - yy) * K(13)
        + -0.5900435899266435 * x * (xx - 3.0 * yy) * K(14);
      #undef K
      return c;
    }

    // Three stable pseudo-random numbers from 0 to 1 per Gaussian.
    float3 hash3(uint n) {
      n = (n << 13U) ^ n;
      n = n * (n * n * 15731U + 789221U) + 1376312589U;
      uint3 k = n * uint3(n, n * 16807U, n * 48271U);
      return float3((k >> 8U) & uint3(0xffffffU)) / float(0xffffff);
    }

    struct VertexOut {
      float4 position [[position]];
      float4 color;
      float2 local;
    };

    vertex VertexOut splat_vertex(
      uint vertexId [[vertex_id]],
      uint instanceId [[instance_id]],
      device const Splat *splats [[buffer(0)]],
      device const uint *order [[buffer(1)]],
      constant Uniforms &u [[buffer(2)]],
      device const half *sh [[buffer(3)]]
    ) {
      VertexOut out;
      out.position = float4(0.0, 0.0, 2.0, 1.0);
      out.color = float4(0.0);
      out.local = float2(0.0);

      uint index = order[instanceId];
      Splat s = splats[index];
      float3 position = s.centerOpacity.xyz;
      float opacity = s.centerOpacity.w;
      float3x3 sigma = float3x3(
        float3(s.covA.x, s.covA.y, s.covA.z),
        float3(s.covA.y, s.covA.w, s.covB.x),
        float3(s.covA.z, s.covB.x, s.covB.y)
      );

      // Scattered, a Gaussian becomes a small bright spark flung out along a curve. Each leaves and arrives on its
      // own schedule, so the scene seems to condense out of a swirl of points.
      float spark = 0.0;
      if (u.clip.w > 0.0) {
        float3 h = hash3(index);
        float delay = fract(h.x * 7.13 + h.y * 3.71 + h.z * 1.91);
        spark = clamp(u.clip.w * 1.8 - delay * 0.8, 0.0, 1.0);
        spark = spark * spark * (3.0 - 2.0 * spark);
        float3 direction = normalize(h * 2.0 - 1.0 + float3(1e-4));
        float3 offset = direction * u.eye.w * (0.5 + 1.5 * h.y) * spark;
        float angle = spark * 2.2;
        float ca = cos(angle), sa = sin(angle);
        position += float3(ca * offset.x + sa * offset.z, offset.y, -sa * offset.x + ca * offset.z);
        float size = u.eye.w * 0.004;
        sigma = sigma * (1.0 - spark) + float3x3(size * size) * spark;
        opacity = mix(opacity, max(opacity, 0.85), spark);
      }

      float4 v = u.view * float4(position, 1.0);
      if (v.z < u.clip.x) { return out; }

      float fx = u.projection.x, fy = u.projection.y;
      float width = u.projection.z, height = u.projection.w;
      float3x3 rotation = float3x3(u.view[0].xyz, u.view[1].xyz, u.view[2].xyz);
      float3x3 covView = rotation * sigma * transpose(rotation);

      float limX = 1.3 * 0.5 * width / fx;
      float limY = 1.3 * 0.5 * height / fy;
      float tx = clamp(v.x / v.z, -limX, limX) * v.z;
      float ty = clamp(v.y / v.z, -limY, limY) * v.z;
      float3 j0 = float3(fx / v.z, 0.0, -fx * tx / (v.z * v.z));
      float3 j1 = float3(0.0, fy / v.z, -fy * ty / (v.z * v.z));
      float3 a = covView * j0;
      float3 b = covView * j1;
      float c00 = dot(j0, a) + 0.3;
      float c01 = dot(j0, b);
      float c11 = dot(j1, b) + 0.3;

      float mid = 0.5 * (c00 + c11);
      float spread = sqrt(max(0.1, mid * mid - (c00 * c11 - c01 * c01)));
      float l1 = mid + spread;
      float l2 = max(mid - spread, 0.1);
      float2 axis1 = abs(c01) < 1e-7 ? (c00 >= c11 ? float2(1.0, 0.0) : float2(0.0, 1.0)) : normalize(float2(c01, l1 - c00));
      float2 axis2 = float2(-axis1.y, axis1.x);

      float2 center = float2(fx * v.x / v.z + 0.5 * width, fy * v.y / v.z + 0.5 * height);
      float2 corner = float2((vertexId & 1) ? 1.0 : -1.0, (vertexId & 2) ? 1.0 : -1.0);
      float2 extent = 3.0 * (corner.x * sqrt(l1) * axis1 + corner.y * sqrt(l2) * axis2);
      extent = clamp(extent, float2(-1024.0), float2(1024.0));
      float2 pixel = center + extent;

      if (center.x < -300.0 || center.x > width + 300.0 || center.y < -300.0 || center.y > height + 300.0) { return out; }

      out.position = float4(pixel.x / width * 2.0 - 1.0, 1.0 - pixel.y / height * 2.0, 0.5, 1.0);
      int degree = int(u.clip.y);
      int coefficients = int(u.clip.z);
      float3 dir = normalize(s.centerOpacity.xyz - u.eye.xyz);
      float3 rgb = sh_colour(s.color.rgb, dir, sh + index * uint(coefficients * 3), degree);
      rgb = mix(rgb, rgb * 1.4 + 0.15, spark);
      out.color = float4(clamp(rgb, 0.0, 1.0), opacity);
      out.local = corner * 3.0;
      return out;
    }

    fragment float4 splat_fragment(VertexOut in [[stage_in]]) {
      float alpha = in.color.a * exp(-0.5 * dot(in.local, in.local));
      if (alpha < 1.0 / 255.0) { discard_fragment(); }
      return float4(in.color.rgb * alpha, alpha);
    }
    """
}
