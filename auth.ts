import type { Account, NextAuthOptions, Profile } from "next-auth";
import type { JWT } from "next-auth/jwt";
import KeycloakProvider from "next-auth/providers/keycloak";

import { loadConfig } from "@/lib/config";
import { accessTokenStillValid, KeycloakTokenRefreshError, refreshKeycloakAccessToken } from "@/lib/auth/keycloak-token";
import { actorFromProfile } from "@/lib/auth/session";

const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
const SESSION_IDLE_SECONDS = 30 * 60;

export const REFRESH_ACCESS_TOKEN_ERROR = "RefreshAccessTokenError";

function storeAccountInToken(token: JWT, account: Account): void {
  token.accessToken = account.access_token;
  token.refreshToken = account.refresh_token;
  token.accessTokenExpiresAt = account.expires_at;
}

function applyActorToToken(token: JWT, profile: Profile | undefined) {
  if (!profile) return;

  const config = loadConfig();
  const actor = actorFromProfile(profile, config.roleClaim, config.roleMapping);

  if (!actor) return;

  token.sub = actor.sub;
  token.email = actor.email;
  token.name = actor.username;
  token.username = actor.username;
  token.role = actor.role;
}

async function ensureFreshAccessToken(token: JWT): Promise<JWT> {
  if (accessTokenStillValid(token.accessTokenExpiresAt)) {
    delete token.error;
    return token;
  }

  if (!token.refreshToken) return token;

  const config = loadConfig();

  try {
    const refreshed = await refreshKeycloakAccessToken({
      issuer: config.keycloakIssuer,
      clientId: config.keycloakClientId,
      clientSecret: config.keycloakClientSecret,
      refreshToken: token.refreshToken
    });

    token.accessToken = refreshed.accessToken;
    token.refreshToken = refreshed.refreshToken;
    token.accessTokenExpiresAt = refreshed.accessTokenExpiresAt;
    delete token.error;
  } catch (error) {
    if (error instanceof KeycloakTokenRefreshError) {
      token.error = REFRESH_ACCESS_TOKEN_ERROR;
    }
  }

  return token;
}

export function getAuthOptions(): NextAuthOptions {
  const config = loadConfig();

  // NextAuth infers cookie `secure` from whether NEXTAUTH_URL is HTTPS. When
  // ALLOW_INSECURE_HTTP is set for a trusted internal-network deployment (see
  // lib/config.ts), NEXTAUTH_URL is intentionally HTTP, so that inference
  // would otherwise mark the session/callback cookies `secure: true` and the
  // browser would silently drop them — sign-in would appear to succeed but
  // never actually authenticate. Override explicitly to keep behavior
  // consistent with the HTTPS check we already relaxed.
  const useSecureCookies = !config.allowsInsecureHttp && !config.isLocalDevelopment;
  const cookiePrefix = useSecureCookies ? "__Secure-" : "";

  return {
    pages: {
      signIn: "/sign-in",
    },
    useSecureCookies,
    cookies: {
      sessionToken: {
        name: `${cookiePrefix}next-auth.session-token`,
        options: {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          secure: useSecureCookies
        }
      }
    },
    providers: [
      KeycloakProvider({
        clientId: config.keycloakClientId,
        clientSecret: config.keycloakClientSecret,
        issuer: config.keycloakIssuer
      })
    ],
    secret: config.nextAuthSecret,
    session: {
      strategy: "jwt",
      maxAge: SESSION_MAX_AGE_SECONDS,
      updateAge: SESSION_IDLE_SECONDS
    },
    callbacks: {
      async signIn({ profile }) {
        return actorFromProfile(profile, config.roleClaim, config.roleMapping) !== null;
      },
      async jwt({ token, account, profile }) {
        if (account) {
          storeAccountInToken(token, account);
        }

        applyActorToToken(token, profile);

        return ensureFreshAccessToken(token);
      },
      async session({ session, token }) {
        if (token.error) {
          session.error = token.error;
          return session;
        }

        if (!token.sub || !token.role) return session;

        session.user = {
          ...session.user,
          sub: token.sub,
          role: token.role,
          name: typeof token.name === "string" ? token.name : null,
          email: typeof token.email === "string" ? token.email : null
        };

        return session;
      }
    }
  };
}