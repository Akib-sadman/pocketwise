"use client"

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html>
      <body style={{ margin: 0, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif", background: "#0a0a0f", color: "#fff" }}>
        <div style={{ textAlign: "center", maxWidth: 400, padding: 24 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Pocketwise</h1>
          <p style={{ color: "#a1a1aa", marginBottom: 24 }}>
            Something went wrong loading the app. Your data is safe - please try again.
          </p>
          <button
            onClick={reset}
            style={{ background: "#0f766e", color: "#fff", border: "none", borderRadius: 8, padding: "10px 20px", fontWeight: 500, cursor: "pointer" }}
          >
            Try Again
          </button>
        </div>
      </body>
    </html>
  )
}
