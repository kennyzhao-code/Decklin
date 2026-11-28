import { NextResponse } from "next/server";

/**
 * Mints a short-lived Deepgram JWT for the browser. The real API key stays on
 * the server: a key shipped to the page is a key anyone in the room can lift.
 */
export async function POST() {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "DEEPGRAM_API_KEY is not set. Add it to .env.local and restart the dev server." },
      { status: 503 },
    );
  }

  const res = await fetch("https://api.deepgram.com/v1/auth/grant", {
    method: "POST",
    headers: { Authorization: `Token ${apiKey}`, "Content-Type": "application/json" },
    // A pitch runs long; 30s (the default) expires before the socket opens on a slow network.
    body: JSON.stringify({ ttl_seconds: 300 }),
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: `Deepgram rejected the key grant: ${await res.text()}` },
      { status: 502 },
    );
  }

  const grant = await res.json();
  return NextResponse.json(grant, { headers: { "cache-control": "no-store" } });
}
