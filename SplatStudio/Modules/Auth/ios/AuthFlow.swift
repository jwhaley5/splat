internal import CryptoKit
internal import Foundation

/// Progress lines for the Xcode console. Never include tokens, codes or the verifier.
func authLog(_ message: String) {
  NSLog("[Auth] %@", message)
}

struct AuthConfig {
  let domain: String
  let clientId: String
  let redirectUri: String
  let signOutUri: String

  var callbackScheme: String { URL(string: redirectUri)?.scheme ?? "" }
}

enum AuthError: Error {
  case cancelled
  case notInvited
  case failed(String)

  /// What JavaScript sees as the rejection message.
  var code: String {
    switch self {
    case .cancelled: return "cancelled"
    case .notInvited: return "not_invited"
    case .failed(let message): return message
    }
  }
}

/// The parts of sign-in that need no device: PKCE, the sign-in address, reading the redirect, reading a token.
enum AuthFlow {
  struct Pkce {
    let verifier: String
    let challenge: String
  }

  static func base64URL(_ data: Data) -> String {
    data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }

  static func randomString(bytes: Int) -> String {
    var data = Data(count: bytes)
    let status = data.withUnsafeMutableBytes { SecRandomCopyBytes(kSecRandomDefault, bytes, $0.baseAddress!) }
    precondition(status == errSecSuccess, "Secure random bytes were unavailable")
    return base64URL(data)
  }

  static func challenge(for verifier: String) -> String {
    base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
  }

  static func makePkce() -> Pkce {
    let verifier = randomString(bytes: 48)
    return Pkce(verifier: verifier, challenge: challenge(for: verifier))
  }

  static func authorizeURL(_ config: AuthConfig, challenge: String, state: String) -> URL? {
    var components = URLComponents(string: config.domain + "/oauth2/authorize")
    components?.queryItems = [
      URLQueryItem(name: "client_id", value: config.clientId),
      URLQueryItem(name: "response_type", value: "code"),
      URLQueryItem(name: "scope", value: "openid email profile"),
      URLQueryItem(name: "redirect_uri", value: config.redirectUri),
      URLQueryItem(name: "identity_provider", value: "Google"),
      URLQueryItem(name: "code_challenge", value: challenge),
      URLQueryItem(name: "code_challenge_method", value: "S256"),
      URLQueryItem(name: "state", value: state),
    ]
    return components?.url
  }

  /// The authorization code from the redirect, or the reason sign-in was refused.
  static func code(from callback: URL, expectedState: String) throws -> String {
    let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
    func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
    guard value("state") == expectedState else { throw AuthError.failed("The sign-in response did not match the request.") }
    if let error = value("error") {
      let detail = value("error_description") ?? error
      if detail.contains("has not been invited") { throw AuthError.notInvited }
      throw AuthError.failed(detail)
    }
    guard let code = value("code"), !code.isEmpty else { throw AuthError.failed("The sign-in response had no code.") }
    return code
  }

  static func claims(ofJWT token: String) -> [String: Any]? {
    let parts = token.split(separator: ".")
    guard parts.count >= 2 else { return nil }
    var payload = String(parts[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    payload += String(repeating: "=", count: (4 - payload.count % 4) % 4)
    guard let data = Data(base64Encoded: payload) else { return nil }
    return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
  }

  static func formBody(_ fields: [String: String]) -> Data {
    let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
    let encoded = fields.sorted { $0.key < $1.key }.map { key, value in
      "\(key)=\(value.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")"
    }
    return Data(encoded.joined(separator: "&").utf8)
  }
}
