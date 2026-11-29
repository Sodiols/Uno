"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Panel } from "@/components/layout/Page";
import { AvatarPicker } from "@/components/profile/AvatarPicker";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Choice";
import { Field } from "@/components/ui/Field";
import { useAuth } from "@/features/authentication/useAuth";
import { loadLocal, newLocalGame, saveLocal, type LocalSave } from "@/features/single-player/useLocalGame";
import type { BotLevel } from "@/lib/game/bots";

const LEVELS: { value: BotLevel; label: string; text: string }[] = [
  { value: "easy", label: "Easy", text: "Plays any legal card, often forgets to call UNO." },
  { value: "normal", label: "Normal", text: "Keeps colours, saves wilds, punishes a short hand." },
  { value: "hard", label: "Hard", text: "Tracks the discards, reads what you lack, bluffs when it matters." },
];

export function BotSetup() {
  const router = useRouter();
  const { profile } = useAuth();
  const [opponents, setOpponents] = useState(3);
  const [level, setLevel] = useState<BotLevel>("normal");
  const [saved] = useState<LocalSave | null>(() => loadLocal());
  const resume = saved && saved.state.phase !== "MATCH_FINISHED" ? saved : null;
  // Until the player edits them, name and avatar follow the profile, then the last local game.
  const [nameEdit, setName] = useState<string | null>(null);
  const [avatarEdit, setAvatar] = useState<string | null>(null);
  const name = nameEdit ?? profile?.display_name ?? saved?.config.name ?? "You";
  const avatar = avatarEdit ?? profile?.avatar ?? saved?.config.avatar ?? "red-oval";

  const valid = name.trim().length >= 1 && name.trim().length <= 24;
  const start = () => {
    saveLocal(newLocalGame({ opponents, level, name: name.trim(), avatar }));
    router.push("/game/local");
  };

  return (
    <div className="flex flex-col gap-4">
      {resume ? (
        <Panel className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[16px] font-semibold">Game in progress</h2>
            <p className="num text-[14px] text-muted">
              Round {resume.state.round} against {resume.config.opponents} {resume.config.level} {resume.config.opponents === 1 ? "bot" : "bots"} · you have {resume.state.players[0].score} points
            </p>
          </div>
          <Button variant="primary" onClick={() => router.push("/game/local")}>
            Resume
          </Button>
        </Panel>
      ) : null}
      <Panel>
        <form
          className="flex flex-col gap-7"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) start();
          }}
        >
          <Segmented label="Opponents" value={opponents} onChange={setOpponents} options={Array.from({ length: 9 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} />
          <div>
            <Segmented label="Difficulty" value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l.value, label: l.label }))} />
            <p className="mt-2 text-[14px] text-muted">{LEVELS.find((l) => l.value === level)!.text}</p>
          </div>
          <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="Your name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} error={valid ? null : "Use 1 to 24 characters."} />
          </div>
          <AvatarPicker value={avatar} onChange={setAvatar} name={name} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" size="lg" disabled={!valid}>
              {resume ? "Start a new game" : "Start game"}
            </Button>
            <span className="text-[13px] text-muted">First to 500 points wins the match.</span>
          </div>
        </form>
      </Panel>
    </div>
  );
}
