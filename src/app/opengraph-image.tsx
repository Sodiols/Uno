import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "We Play UNO: a fan of red, yellow, green, blue and wild cards with the title We Play UNO";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FAN = ["blue/7", "green/reverse", "yellow/skip", "wild", "red/draw-two", "wild-draw-four"];
const card = (name: string) =>
  `data:image/svg+xml;base64,${readFileSync(join(process.cwd(), "public/assets/cards", `${name}.svg`)).toString("base64")}`;

/** Site-wide share preview, drawn from the supplied card artwork. */
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#080808", color: "white", padding: 64, position: "relative" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 560 }}>
          <div style={{ fontSize: 92, fontWeight: 800, letterSpacing: -3, lineHeight: 0.95 }}>We Play UNO</div>
          <div style={{ fontSize: 34, color: "#b4b4b4", marginTop: 24, lineHeight: 1.3 }}>Play friends, strangers or bots. Original rules, first to 500.</div>
          <div style={{ display: "flex", marginTop: 40, fontSize: 26, color: "#080808", background: "white", borderRadius: 999, padding: "14px 30px", alignSelf: "flex-start", fontWeight: 700 }}>
            Free in your browser
          </div>
        </div>
        {FAN.map((c, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img elements
          <img
            key={c}
            src={card(c)}
            width={204}
            height={300}
            alt=""
            style={{ position: "absolute", left: 640 + i * 70, top: 190 + Math.abs(i - 2.5) * 14, transform: `rotate(${(i - 2.5) * 8}deg)` }}
          />
        ))}
      </div>
    ),
    size,
  );
}
