import { StateScreen } from "@/components/layout/StateScreen";
import { ButtonLink } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <StateScreen kind="custom" title="Nothing on this table" text="That page does not exist. The link may be old, or the room has closed.">
      <ButtonLink href="/" variant="primary">
        Home
      </ButtonLink>
      <ButtonLink href="/play">Play</ButtonLink>
    </StateScreen>
  );
}
