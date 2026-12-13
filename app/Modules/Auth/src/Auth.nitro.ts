import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Auth'

@iOS({ language: 'swift', implementation: { className: 'HybridAuth' } })
export declare class Auth extends HybridObject {
  public constructor()
  /** Tells the module where to sign in. Call once at startup, before anything else. */
  configure(domain: string, clientId: string, redirectUri: string, signOutUri: string): void
  /** Email of the signed-in user, read from the Keychain with no network. Undefined when signed out. */
  currentUser(): string | undefined
  /** The signed-in user's Google profile photo address (https), from the last ID token. Undefined when signed out or when there is none. */
  currentPicture(): string | undefined
  /** Opens the secure web sign-in. Resolves with the user's email. Rejects with "cancelled", "not_invited", or a message. */
  signIn(): Promise<string>
  /** A valid access token, renewed first when it is about to expire. Undefined when there is no session, or when the session has ended (the Keychain is cleared). Rejects when the network fails, which does not end the session. */
  accessToken(): Promise<string | undefined>
  /** Revokes the refresh token on the server and clears the Keychain. The sign-in browser session is ephemeral, so there is nothing else to end. */
  signOut(): Promise<void>
}
