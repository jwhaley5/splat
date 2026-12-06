internal import Foundation
internal import NitroModules

final class HybridAuth: HybridAuthSpec {
  private var config: AuthConfig?
  private let session = TokenSession()

  func configure(domain: String, clientId: String, redirectUri: String, signOutUri: String) throws {
    config = AuthConfig(domain: domain, clientId: clientId, redirectUri: redirectUri, signOutUri: signOutUri)
  }

  func currentUser() throws -> String? {
    guard Keychain.read(TokenSession.refreshAccount) != nil else { return nil }
    return Keychain.read(TokenSession.emailAccount)
  }

  func signIn() throws -> Promise<String> {
    let config = try requireConfig()
    return .async { [session] in
      do { return try await session.signIn(config) }
      catch let error as AuthError { throw RuntimeError(error.code) }
    }
  }

  func accessToken() throws -> Promise<String?> {
    let config = try requireConfig()
    return .async { [session] in
      do { return try await session.accessToken(config) }
      catch let error as AuthError { throw RuntimeError(error.code) }
    }
  }

  func signOut() throws -> Promise<Void> {
    let config = try requireConfig()
    return .async { [session] in await session.signOut(config) }
  }

  private func requireConfig() throws -> AuthConfig {
    guard let config else { throw RuntimeError("Sign-in is not configured") }
    return config
  }
}
