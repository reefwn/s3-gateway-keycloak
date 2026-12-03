import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { SessionProvider, signOut, useSession } = vi.hoisted(() => ({
  SessionProvider: vi.fn(({ children }: { children: React.ReactNode }) => <div data-testid="session-provider">{children}</div>),
  signOut: vi.fn(),
  useSession: vi.fn(() => ({ data: null }))
}));

vi.mock("next-auth/react", () => ({ SessionProvider, signOut, useSession }));

import { AuthSessionProvider } from "@/components/auth-session-provider";

describe("AuthSessionProvider", () => {
  it("polls the session on an interval while the workspace is open", () => {
    render(
      <AuthSessionProvider>
        <p>Workspace</p>
      </AuthSessionProvider>
    );

    expect(SessionProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        refetchInterval: 60,
        refetchOnWindowFocus: true
      }),
      undefined
    );
  });
});