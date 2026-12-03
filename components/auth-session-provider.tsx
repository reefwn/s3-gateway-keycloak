"use client";

import { SessionProvider, signOut, useSession } from "next-auth/react";
import type { ReactNode } from "react";
import { useEffect } from "react";

const SESSION_REFETCH_INTERVAL_SECONDS = 60;

function SessionExpiryWatch() {
  const { data: session } = useSession();

  useEffect(() => {
    if (session?.error) {
      void signOut({ callbackUrl: "/sign-in" });
    }
  }, [session?.error]);

  return null;
}

export function AuthSessionProvider({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <SessionProvider refetchInterval={SESSION_REFETCH_INTERVAL_SECONDS} refetchOnWindowFocus>
      <SessionExpiryWatch />
      {children}
    </SessionProvider>
  );
}