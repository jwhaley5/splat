internal import Foundation

/// Holds the session: signs in, keeps the refresh token in the Keychain, and hands out a fresh access token.
/// An actor so two requests that find the token expired share one refresh. With refresh-token rotation a second
/// refresh with the old token would otherwise race the first.
actor TokenSession {
  static let refreshAccount = "refreshToken"
  static let emailAccount = "email"
  static let pictureAccount = "picture"

  private var cachedToken: String?
  private var cachedExpiry = Date.distantPast
  private var refreshing: Task<String?, Error>?
  private var signingIn = false
  /// Bumped whenever the session is replaced or cleared. A refresh that started under an older value is discarded,
  /// so it cannot write a token back after sign-out or over a newer sign-in.
  private var epoch = 0

  func signIn(_ config: AuthConfig) async throws -> String {
    guard !signingIn else { throw AuthError.failed("Sign-in is already open.") }
    signingIn = true
    defer { signingIn = false }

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
    guard let id = tokens.json["id_token"] as? String, let email = AuthFlow.claims(ofJWT: id)?["email"] as? String, !email.isEmpty
    else { throw AuthError.failed("The sign-in response did not include an email address.") }

    epoch += 1
    refreshing?.cancel()
    refreshing = nil
    _ = try keep(tokens.json, refresh: refresh, email: email)
    return email
  }

  func accessToken(_ config: AuthConfig) async throws -> String? {
    if let token = cachedToken, cachedExpiry.timeIntervalSinceNow > 60 { return token }
    guard let refresh = Keychain.read(Self.refreshAccount) else { return nil }
    if let refreshing { return try await refreshing.value }
    let started = epoch
    let task = Task<String?, Error> { try await self.renew(config, refresh: refresh, epoch: started) }
    refreshing = task
    // Clear only our own task: a newer one may have replaced it if the session changed in the meantime.
    defer { if refreshing == task { refreshing = nil } }
    return try await task.value
  }

  func signOut(_ config: AuthConfig) async {
    let refresh = Keychain.read(Self.refreshAccount)
    // Clear first and cancel any renewal in flight, so nothing can write a token back while the revoke runs.
    clear()
    guard let refresh else { return }
    do {
      _ = try await Self.request(config, ["token": refresh, "client_id": config.clientId], path: "/oauth2/revoke")
    } catch {
      // Signed out on this device either way. The token stays valid on the server until it expires.
      authLog("sign-out: the token could not be revoked on the server")
    }
  }

  private func renew(_ config: AuthConfig, refresh: String, epoch started: Int) async throws -> String? {
    let response: (status: Int, json: [String: Any])
    do {
      response = try await Self.request(config, ["grant_type": "refresh_token", "client_id": config.clientId, "refresh_token": refresh])
    } catch let error as URLError where Self.isConnectivity(error) {
      throw AuthError.failed("You appear to be offline.")
    } catch {
      // Cancelled because the session changed: whoever is waiting gets the current token, if there is one.
      if started != epoch { return cachedToken }
      throw AuthError.failed("The session could not be renewed (\(error.localizedDescription)).")
    }
    // The session changed while this was in flight (sign-out, or a newer sign-in): its result is not ours to keep.
    guard started == epoch else { return cachedToken }
    if response.status == 200 { return try keep(response.json, refresh: refresh, email: nil) }
    if response.status == 400, response.json["error"] as? String == "invalid_grant" {
      clear()  // revoked or expired: the session is over
      return nil
    }
    throw AuthError.failed("The session could not be renewed (\(response.status)).")
  }

  /// Saves what a token response carries and returns the access token. Rotation means a new refresh token each time.
  private func keep(_ json: [String: Any], refresh: String, email: String?) throws -> String {
    guard let access = json["access_token"] as? String else { throw AuthError.failed("The sign-in response had no access token.") }
    // The server has already consumed the old refresh token, so a lost write here would end the session.
    guard Keychain.write((json["refresh_token"] as? String) ?? refresh, account: Self.refreshAccount) else {
      throw AuthError.failed("The session could not be saved on this device.")
    }
    if let email {
      guard Keychain.write(email, account: Self.emailAccount) else {
        throw AuthError.failed("The session could not be saved on this device.")
      }
    } else if let id = json["id_token"] as? String, let claim = AuthFlow.claims(ofJWT: id)?["email"] as? String, !claim.isEmpty {
      Keychain.write(claim, account: Self.emailAccount)
    }
    if let id = json["id_token"] as? String { keepPicture(AuthFlow.claims(ofJWT: id)?["picture"]) }
    cachedToken = access
    cachedExpiry = Date().addingTimeInterval((json["expires_in"] as? Double) ?? 3600)
    return access
  }

  /// The Google photo address, shown on the menu. Not needed for the session, so a failed write is ignored.
  /// Only https is kept, since the app downloads it; a token without one removes a photo kept from before.
  private func keepPicture(_ claim: Any?) {
    if let url = claim as? String, url.hasPrefix("https://") {
      Keychain.write(url, account: Self.pictureAccount)
    } else {
      Keychain.delete(Self.pictureAccount)
    }
  }

  private func clear() {
    epoch += 1
    refreshing?.cancel()
    refreshing = nil
    Keychain.delete(Self.refreshAccount)
    Keychain.delete(Self.emailAccount)
    Keychain.delete(Self.pictureAccount)
    cachedToken = nil
    cachedExpiry = .distantPast
  }

  private static func isConnectivity(_ error: URLError) -> Bool {
    [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed,
     .internationalRoamingOff, .dataNotAllowed].contains(error.code)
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
