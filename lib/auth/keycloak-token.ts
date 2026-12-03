type KeycloakTokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  error?: string;
};

export type RefreshedKeycloakTokens = Readonly<{
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: number;
}>;

export class KeycloakTokenRefreshError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "KeycloakTokenRefreshError";
  }
}

function issuerTokenEndpoint(issuer: string): string {
  const base = issuer.endsWith("/") ? issuer.slice(0, -1) : issuer;
  return `${base}/protocol/openid-connect/token`;
}

export async function refreshKeycloakAccessToken(input: Readonly<{
  issuer: string;
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}>): Promise<RefreshedKeycloakTokens> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: input.clientId,
    client_secret: input.clientSecret,
    refresh_token: input.refreshToken
  });

  const response = await fetch(issuerTokenEndpoint(input.issuer), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store"
  });

  const payload = (await response.json()) as KeycloakTokenResponse;

  if (!response.ok || payload.error || !payload.access_token || typeof payload.expires_in !== "number") {
    throw new KeycloakTokenRefreshError(
      payload.error ?? "Keycloak token refresh failed",
      response.status
    );
  }

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? input.refreshToken,
    accessTokenExpiresAt: Math.floor(Date.now() / 1000) + payload.expires_in
  };
}

export function accessTokenStillValid(accessTokenExpiresAt: number | undefined, bufferSeconds = 60): boolean {
  if (accessTokenExpiresAt === undefined) return false;

  return Date.now() < accessTokenExpiresAt * 1000 - bufferSeconds * 1000;
}