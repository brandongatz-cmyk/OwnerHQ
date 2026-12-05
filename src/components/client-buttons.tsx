"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "./post";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="btn btn-quiet"
      onClick={async () => {
        await send("/api/logout", "POST");
        router.replace("/login");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}

export function RevokeButton({ hash, own }: { hash: string; own: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn btn-quiet"
      disabled={done}
      onClick={async () => {
        if (own && !confirm("This is the session you're using. Sign it out?")) return;
        const r = await send(`/api/sessions/${hash}`, "DELETE");
        if (r.ok) {
          setDone(true);
          if (own) router.replace("/login");
          else router.refresh();
        }
      }}
    >
      {done ? "Signed out" : "Sign out"}
    </button>
  );
}
