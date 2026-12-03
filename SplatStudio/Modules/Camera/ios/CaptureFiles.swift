internal import Foundation

enum CaptureFiles {
  static func directory() throws -> URL {
    try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("Captures", isDirectory: true)
  }
}
