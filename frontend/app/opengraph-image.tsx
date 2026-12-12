import { ImageResponse } from "next/og"

export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f766e",
        }}
      >
        <div
          style={{
            display: "flex",
            width: 160,
            height: 160,
            borderRadius: 40,
            background: "rgba(255,255,255,0.18)",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 40,
          }}
        >
          {}
          <svg width="88" height="88" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
            <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
            <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
          </svg>
        </div>
        <div style={{ display: "flex", fontSize: 64, fontWeight: 700, color: "white" }}>Pocketwise</div>
        <div style={{ display: "flex", fontSize: 28, color: "rgba(255,255,255,0.85)", marginTop: 16 }}>
          Personal &amp; Family Finance Tracker
        </div>
      </div>
    ),
    { ...size }
  )
}
