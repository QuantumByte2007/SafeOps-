/**
 * Staff sign-in with Keycloak (one realm "tiko", public client "frontend", Authorization Code +
 * PKCE S256). Keycloak only says WHO the user is; the organization, role and sites come from the
 * platform database through the api-gateway (GET /api/platform/me).
 *
 * Keycloak is started lazily, the first time a call needs a token: public pages (landing, signup
 * before login, customer pages) never talk to it.
 */
import Keycloak from 'keycloak-js';

const keycloak = new Keycloak({
  url: import.meta.env.VITE_KEYCLOAK_URL ?? 'http://localhost:8080',
  realm: import.meta.env.VITE_KEYCLOAK_REALM ?? 'tiko',
  clientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? 'frontend',
});

let started: Promise<boolean> | null = null;

/** keycloak-js must be initialized once, before any other call (login included). */
function init(onLoad: 'check-sso' | undefined): Promise<boolean> {
  started ??= keycloak.init({ onLoad, pkceMethod: 'S256', checkLoginIframe: false }).catch(() => false);
  return started;
}

/** Picks up an existing Keycloak session (or the answer of a login redirect). Never asks for a password. */
export const startAuth = () => init('check-sso');

/** A fresh access token, or null when nobody is signed in (or Keycloak cannot be reached). */
export async function accessToken(): Promise<string | null> {
  if (!(await startAuth())) return null;
  try {
    await keycloak.updateToken(30);
  } catch {
    return null;
  }
  return keycloak.token ?? null;
}

/** Sends the user to the Keycloak sign-in page, then back to `path`. */
export function login(path: string) {
  // no check-sso round trip first: the user asked to sign in, go straight to the sign-in page
  void init(undefined).then(() => keycloak.login({ redirectUri: window.location.origin + path }));
}

export function registerCitizen(path: string) {
  void init(undefined).then(() => keycloak.register({ redirectUri: window.location.origin + path }));
}

export function logout() {
  void init(undefined).then(() => keycloak.logout({ redirectUri: window.location.origin + '/' }));
}
