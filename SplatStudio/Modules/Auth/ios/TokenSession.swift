internal import Foundation

/// Holds the session: signs in, keeps the refresh token in the Keychain, and hands out a fresh access token.
/// An actor so two requests that find the token expired share one refresh. With refresh-token rotation a second
/// refresh with the old token would otherwise race the first.
actor TokenSession {
  static let refreshAccount = "refreshToken"
  static let emailAccount = "email"

  private var cachedToken: String?
  private var cachedExpiry = Date.distantPast
  private var refreshing: Task<String?, Error>?

  func signIn(_ config: AuthConfig) async throws -> String {
    let pkce = AuthFlow.makePkce()
    let state = AuthFlow.randomString(bytes: 16)
    guard let url = AuthFlow.authorizeURL(config, challenge: pkce.challenge, state: state) else {
      throw AuthError.failed("The sign-in settings are invalid.")
    }
    authLog("opening the web session")
    let callback = try await WebSession.run(url: url, callbackScheme: config.callbackScheme)
    authLog("web session returned to the app")
    let code = try AuthFlow.code(from: callback, expectedState: state)
    authLog("exchanging the code")
    let tokens = try await Self.request(config, [
      "grant_type": "authorization_code", "client_id": config.clientId, "code": code,
      "redirect_uri": config.redirectUri, "code_verifier": pkce.verifier,
    ])
    authLog("token endpoint answered \(tokens.status)")
    guard tokens.status == 200, let refresh = tokens.json["refresh_token"] as? String else {
      throw AuthError.failed("Sign-in could not be completed (\(tokens.json["error"] as? String ?? "\(tokens.status)")).")
    }
    _ = try keep(tokens.json, refresh: refresh)
    return Keychain.read(Self.emailAccount) ?? ""
  }

  func accessToken(_ config: AuthConfig) async throws -> String? {
    if let token = cachedToken, cachedExpiry.timeIntervalSinceNow > 60 { return token }
    guard let refresh = Keychain.read(Self.refreshAccount) else { return nil }
    if let refreshing { return try await refreshing.value }
    let task = Task<String?, Error> { try await self.renew(config, refresh: refresh) }
    refreshing = task
    defer { refreshing = nil }
    return try await task.value
  }

  func signOut(_ config: AuthConfig) async {
    if let refresh = Keychain.read(Self.refreshAccount) {
      _ = try? await Self.request(config, ["token": refresh, "client_id": config.clientId], path: "/oauth2/revoke")
    }
    clear()
    var logout = URLComponents(string: config.domain + "/logout")
    logout?.queryItems = [
      URLQueryItem(name: "client_id", value: config.clientId),
      URLQueryItem(name: "logout_uri", value: config.signOutUri),
    ]
    if let url = logout?.url { _ = try? await WebSession.run(url: url, callbackScheme: config.callbackScheme) }
  }

  private func renew(_ config: AuthConfig, refresh: String) async throws -> String? {
    let response: (status: Int, json: [String: Any])
    do {
      response = try await Self.request(config, ["grant_type": "refresh_token", "client_id": config.clientId, "refresh_token": refresh])
    } catch {
      throw AuthError.failed("You appear to be offline.")
    }
    if response.status == 200 { return try keep(response.json, refresh: refresh) }
    if response.status == 400, response.json["error"] as? String == "invalid_grant" {
      clear()  // revoked or expired: the session is over
      return nil
    }
    throw AuthError.failed("The session could not be renewed (\(response.status)).")
  }

  /// Saves what a token response carries and returns the access token. Rotation means a new refresh token each time.
  private func keep(_ json: [String: Any], refresh: String) throws -> String {
    guard let access = json["access_token"] as? String else { throw AuthError.failed("The sign-in response had no access token.") }
    Keychain.write((json["refresh_token"] as? String) ?? refresh, account: Self.refreshAccount)
    if let id = json["id_token"] as? String, let email = AuthFlow.claims(ofJWT: id)?["email"] as? String {
      Keychain.write(email, account: Self.emailAccount)
    }
    cachedToken = access
    cachedExpiry = Date().addingTimeInterval((json["expires_in"] as? Double) ?? 3600)
    return access
  }

  private func clear() {
    Keychain.delete(Self.refreshAccount)
    Keychain.delete(Self.emailAccount)
    cachedToken = nil
    cachedExpiry = .distantPast
  }

  private static func request(_ config: AuthConfig, _ fields: [String: String], path: String = "/oauth2/token") async throws -> (status: Int, json: [String: Any]) {
    guard let url = URL(string: config.domain + path) else { throw AuthError.failed("The sign-in settings are invalid.") }
    var request = URLRequest(url: url, timeoutInterval: 20)
    request.httpMethod = "POST"
    request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
    request.httpBody = AuthFlow.formBody(fields)
    let (data, response) = try await URLSession.shared.data(for: request)
    let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    return ((response as? HTTPURLResponse)?.statusCode ?? 0, json)
  }
}
