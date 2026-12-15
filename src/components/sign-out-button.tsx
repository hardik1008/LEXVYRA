"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";

export function SignOutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      loading={pending}
      onClick={async () => {
        setPending(true);
        await authClient.signOut();
        // Hard navigation discards all client-side state, including any confidential previews.
        window.location.replace("/sign-in");
      }}
    >
      Sign out
    </Button>
  );
}
