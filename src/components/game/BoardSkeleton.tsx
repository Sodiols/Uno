import { CardBack } from "./CardFace";

export function BoardSkeleton({ label = "Loading the table…" }: { label?: string }) {
  return (
    <div className="grid h-[100dvh] place-items-center bg-ground" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <div className="flex animate-pulse gap-2" aria-hidden>
          <CardBack width={64} />
          <CardBack width={64} className="rotate-6" />
        </div>
        <p className="text-[14px] text-muted">{label}</p>
      </div>
    </div>
  );
}
