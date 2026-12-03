import { afterEach, describe, expect, it, vi } from "vitest";

import { accessTokenStillValid, KeycloakTokenRefreshError, refreshKeycloakAccessToken } from "@/lib/auth/keycloak-token";

describe("refreshKeycloakAccessToken", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exchanges a refresh token at the issuer token endpoint", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          access_token: "new-access",
          expires_in: 300,
          refresh_token: "new-refresh"
        })
      })
    );

    const refreshed = await refreshKeycloakAccessToken({
      issuer: "http://keycloak.localhost:8080/realms/internal",
      clientId: "s3-browser",
      clientSecret: "secret",
      refreshToken: "old-refresh"
    });

    expect(refreshed.accessToken).toBe("new-access");
    expect(refreshed.refreshToken).toBe("new-refresh");
    expect(refreshed.accessTokenExpiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://keycloak.localhost:8080/realms/internal/protocol/openid-connect/token");
    expect(init.method).toBe("POST");
    expect(String(init.body)).toContain("grant_type=refresh_token");
  });

  it("throws when Keycloak rejects the refresh request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: "invalid_grant" })
      })
    );

    await expect(
      refreshKeycloakAccessToken({
        issuer: "https://keycloak.example/realms/internal",
        clientId: "s3-browser",
        clientSecret: "secret",
        refreshToken: "expired"
      })
    ).rejects.toBeInstanceOf(KeycloakTokenRefreshError);
  });
});

describe("accessTokenStillValid", () => {
  it("returns false inside the refresh buffer", () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 30;
    expect(accessTokenStillValid(expiresAt)).toBe(false);
  });

  it("returns true when expiry is beyond the buffer", () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 120;
    expect(accessTokenStillValid(expiresAt)).toBe(true);
  });
});