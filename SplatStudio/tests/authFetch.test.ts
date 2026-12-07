import { describe, expect, test } from 'bun:test'
import { createAuthFetch, SignedOutError } from '../src/auth/authFetch'

const recorder = () => {
  const calls: { url: string; init: { method?: string; headers?: Record<string, string> } }[] = []
  const fetchImpl = (async (url: string, init: { method?: string; headers?: Record<string, string> }) => {
    calls.push({ url, init })
    return new Response('{}', { status: 200 })
  }) as never
  return { calls, fetchImpl }
}

describe('authenticated requests', () => {
  test('sends the access token and keeps the other headers', async () => {
    const { calls, fetchImpl } = recorder()
    const request = createAuthFetch({
      getAuth: () => ({ accessToken: async () => 'tok-1' }),
      baseUrl: 'https://api.example.com',
      onSignedOut: () => {},
      fetchImpl,
    })
    await request('/scans', { method: 'POST', headers: { 'content-type': 'application/json' } })
    expect(calls[0].url).toBe('https://api.example.com/scans')
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.headers).toEqual({ 'content-type': 'application/json', Authorization: 'Bearer tok-1' })
  })

  test('asks for the token on every request so a renewed token is used', async () => {
    const { calls, fetchImpl } = recorder()
    const tokens = ['old', 'renewed']
    const request = createAuthFetch({
      getAuth: () => ({ accessToken: async () => tokens.shift() }),
      baseUrl: 'https://api.example.com',
      onSignedOut: () => {},
      fetchImpl,
    })
    await request('/scans')
    await request('/scans')
    const used = calls.map((call) => (call.init.headers as Record<string, string>).Authorization)
    expect(used).toEqual(['Bearer old', 'Bearer renewed'])
  })

  test('with no session it reports the sign-out and sends nothing', async () => {
    const { calls, fetchImpl } = recorder()
    let signedOut = 0
    const request = createAuthFetch({
      getAuth: () => ({ accessToken: async () => undefined }),
      baseUrl: 'https://api.example.com',
      onSignedOut: () => { signedOut += 1 },
      fetchImpl,
    })
    await expect(request('/scans')).rejects.toBeInstanceOf(SignedOutError)
    expect(signedOut).toBe(1)
    expect(calls).toHaveLength(0)
  })

  test('a network failure while renewing is not a sign-out', async () => {
    const { fetchImpl } = recorder()
    let signedOut = 0
    const request = createAuthFetch({
      getAuth: () => ({ accessToken: async () => { throw new Error('You appear to be offline.') } }),
      baseUrl: 'https://api.example.com',
      onSignedOut: () => { signedOut += 1 },
      fetchImpl,
    })
    await expect(request('/scans')).rejects.toThrow('offline')
    expect(signedOut).toBe(0)
  })
})
