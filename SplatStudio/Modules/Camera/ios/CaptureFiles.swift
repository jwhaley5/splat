internal import Foundation

enum CaptureFiles {
  static func directory() throws -> URL {
    try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("Captures", isDirectory: true)
  }

  static func recordingURL(_ relativePath: String) throws -> URL {
    guard relativePath.range(of: "^Scans/[A-Za-z0-9-]+\\.mov$", options: .regularExpression) != nil else {
      throw NSError(domain: "Camera", code: 4, userInfo: [NSLocalizedDescriptionKey: "Invalid recording path"])
    }
    let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    return documents.appendingPathComponent(relativePath)
  }

  /// The per-frame pose file saved beside a scan recording: `Scans/<id>.mov` becomes `Scans/<id>.poses.jsonl`.
  static func posesURL(forRecording relativePath: String) throws -> URL {
    let recording = try recordingURL(relativePath)
    return recording.deletingPathExtension().appendingPathExtension("poses.jsonl")
  }

  /// RoomPlan's room saved beside an ARKit scan recorded with the floor plan on: `Scans/<id>.room.json`.
  static func roomURL(forRecording relativePath: String) throws -> URL {
    try recordingURL(relativePath).deletingPathExtension().appendingPathExtension("room.json")
  }

  /// What RoomPlan reported while mapping that room, kept for reading a run afterwards: `Scans/<id>.roomplan.log`.
  static func roomLogURL(forRecording relativePath: String) throws -> URL {
    try recordingURL(relativePath).deletingPathExtension().appendingPathExtension("roomplan.log")
  }

  /// The room as a 3D model, saved by a room-only scan for Quick Look: `Scans/<id>.room.usdz`.
  static func roomModelURL(forRecording relativePath: String) throws -> URL {
    try recordingURL(relativePath).deletingPathExtension().appendingPathExtension("room.usdz")
  }

  /// What the plain camera reported about its lens, saved beside a Camera-source recording: `Scans/<id>.lens.json`.
  static func lensURL(forRecording relativePath: String) throws -> URL {
    try recordingURL(relativePath).deletingPathExtension().appendingPathExtension("lens.json")
  }
}
