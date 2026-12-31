import { ImageResponse } from "next/og";
import { logoDataUri } from "@/lib/logo-image";

export const alt = "Sempe Dollar Murni — Sempe renyah khas Temanggung";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const badge = {
  display: "flex",
  padding: "10px 24px",
  borderRadius: 999,
  border: "2px solid rgba(166,75,42,0.35)",
  backgroundColor: "rgba(166,75,42,0.08)",
  color: "#a64b2a",
  fontSize: 26,
  fontWeight: 600,
} as const;

// The picture shown with a link to the website, e.g. in WhatsApp.
export default async function OpengraphImage() {
  const logo = await logoDataUri;
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: "#f4ebe1",
          color: "#3d2c1e",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Top accent bar */}
        <div
          style={{
            display: "flex",
            height: 16,
            width: "100%",
            background: "linear-gradient(90deg,#a64b2a,#d4af37,#a64b2a)",
          }}
        />

        {/* Decorative glow */}
        <div
          style={{
            position: "absolute",
            right: -140,
            bottom: -140,
            width: 420,
            height: 420,
            borderRadius: "50%",
            background: "rgba(212,175,55,0.20)",
            display: "flex",
          }}
        />

        {/* eslint-disable-next-line @next/next/no-img-element -- next/image does not work in Satori */}
        <img
          src={logo}
          alt=""
          width={360}
          height={360}
          style={{ position: "absolute", right: 70, top: 143, borderRadius: 180, backgroundColor: "#fffdf9" }}
        />

        {/* Content */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            justifyContent: "center",
            padding: "0 90px 0 80px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 26,
              letterSpacing: 8,
              color: "#8c5a3c",
              fontWeight: 600,
            }}
          >
            SEMPE DOLLAR MURNI
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: 76,
              fontWeight: 800,
              marginTop: 14,
              lineHeight: 1.1,
            }}
          >
            <div style={{ display: "flex" }}>Sempe Renyah</div>
            <div style={{ display: "flex" }}>Khas Temanggung</div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 30,
              color: "#5b4636",
              marginTop: 26,
            }}
          >
            Dibuat dengan resep keluarga sejak 1986
          </div>
          <div style={{ display: "flex", gap: 18, marginTop: 44 }}>
            <div style={badge}>Halal MUI</div>
            <div style={badge}>10 Varian Rasa</div>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
