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

  func currentPicture() throws -> String? {
    guard Keychain.read(TokenSession.refreshAccount) != nil else { return nil }
    return Keychain.read(TokenSession.pictureAccount)
  }

  func signIn() throws -> Promise<String> {
    let config = try requireConfig()
    authLog("signIn called")
    return .async { [session] in
      do {
        let email = try await session.signIn(config)
        authLog("signIn finished")
        return email
      } catch let error as AuthError {
        authLog("signIn failed: \(error.code)")
        throw RuntimeError(error.code)
      } catch {
        authLog("signIn failed unexpectedly: \(error)")
        throw error
      }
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
