"use client";
import { useId } from "react";
import { Avatar, AVATARS } from "@/components/ui/Avatar";

const LABEL: Record<string, string> = { oval: "oval", ring: "ring", split: "split" };

export function AvatarPicker({ value, onChange, name }: { value: string; onChange: (v: string) => void; name: string }) {
  const group = useId();
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium">Avatar</legend>
      <div className="flex flex-wrap gap-2">
        {AVATARS.map((a) => {
          const [color, shape] = a.split("-");
          return (
            <label key={a} className="relative cursor-pointer">
              <input type="radio" name={group} className="peer sr-only" checked={value === a} onChange={() => onChange(a)} aria-label={`${color} ${LABEL[shape]}`} />
              <span className="block rounded-full p-1 ring-2 ring-transparent transition-shadow peer-checked:ring-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white">
                <Avatar avatar={a} name={name || "?"} size={40} />
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
