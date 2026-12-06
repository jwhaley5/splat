internal import AuthenticationServices
internal import Foundation
internal import UIKit

/// Runs one system web authentication session and returns the URL it was redirected to.
final class WebSession: NSObject, ASWebAuthenticationPresentationContextProviding {
  private static var active: (session: ASWebAuthenticationSession, owner: WebSession)?

  static func run(url: URL, callbackScheme: String) async throws -> URL {
    try await withCheckedThrowingContinuation { continuation in
      authLog("web session: requested")
      DispatchQueue.main.async {
        authLog("web session: on the main thread")
        let owner = WebSession()
        let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { callback, error in
          active = nil
          authLog("web session: completed, error: \(String(describing: error)), callback: \(callback != nil)")
          if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
            continuation.resume(throwing: AuthError.cancelled)
          } else if let error {
            continuation.resume(throwing: AuthError.failed(error.localizedDescription))
          } else if let callback {
            continuation.resume(returning: callback)
          } else {
            continuation.resume(throwing: AuthError.failed("The sign-in window returned nothing."))
          }
        }
        session.presentationContextProvider = owner
        // Ephemeral: no shared browser cookies, so iOS skips its "wants to use ... to Sign In" prompt and there is
        // nothing to log out of afterwards. The cost is typing the Google account each time, which is rare.
        session.prefersEphemeralWebBrowserSession = true
        active = (session, owner)
        let started = session.start()
        authLog("web session: start() returned \(started)")
        if !started {
          active = nil
          continuation.resume(throwing: AuthError.failed("The sign-in window could not be opened."))
        }
      }
    }
  }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }.first(where: { $0.isKeyWindow }) ?? ASPresentationAnchor()
  }
}
