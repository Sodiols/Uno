"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#080808", color: "#fff", fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0 }}>
        <main style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 28 }}>Something went wrong</h1>
          <p style={{ color: "#b4b4b4" }}>Please reload the page.</p>
          <button type="button" onClick={reset} style={{ marginTop: 16, height: 40, padding: "0 20px", borderRadius: 999, border: 0, background: "#fff", color: "#000", fontWeight: 600 }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
