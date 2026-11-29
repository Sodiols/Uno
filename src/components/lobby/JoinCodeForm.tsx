"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { joinRoomSchema } from "@/lib/validation/api";

/** Room code entry. Navigates to the room, which joins on arrival. */
export function JoinCodeForm({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = joinRoomSchema.safeParse({ code });
        if (!parsed.success) return setErr("Room codes are 6 letters and digits, like K7QX2M.");
        router.push(`/room/${parsed.data.code}`);
      }}
    >
      <label htmlFor={id} className={compact ? "text-sm font-medium text-muted" : "text-sm font-medium"}>
        Have a room code?
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id={id}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
            setErr(null);
          }}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="K7QX2M"
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          className="num h-11 w-full min-w-0 rounded-full bg-raised px-4 text-[16px] font-semibold tracking-[0.12em] text-white uppercase placeholder:font-normal placeholder:tracking-[0.12em] placeholder:text-faint outline-none ring-1 ring-line focus:ring-2 focus:ring-white"
        />
        <Button type="submit" variant="secondary" size="md" className="h-11">
          Join
        </Button>
      </div>
      {err ? (
        <p id={`${id}-err`} role="alert" className="mt-2 text-[13px] text-negative">
          {err}
        </p>
      ) : null}
    </form>
  );
}
