import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";

// Server-side proxy: avoids browser CORS problems and keeps the upstream host
// fixed (only the validated address is substituted, so no SSRF via user input).

const AI_NAME = /^[a-z0-9]{3,15}\.ai$/i;

/** The upstream response shape is unverified, so search the JSON for a ".ai" name. */
function findAiName(value: unknown): string | null {
  if (typeof value === "string") return AI_NAME.test(value) ? value.toLowerCase() : null;
  if (Array.isArray(value)) {
    for (const v of value) { const hit = findAiName(v); if (hit) return hit; }
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) { const hit = findAiName(v); if (hit) return hit; }
  }
  return null;
}

export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address");
  if (!address || !isAddress(address)) {
    return NextResponse.json({ error: "Invalid address" }, { status: 400 });
  }

  const template = process.env.AGENT_ID_NAME_API;
  if (!template) return NextResponse.json({ name: null, reason: "not_configured" });

  try {
    const res = await fetch(template.replace("{address}", address), {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return NextResponse.json({ name: null, reason: `upstream_${res.status}` });
    return NextResponse.json({ name: findAiName(await res.json()) });
  } catch {
    // Name is a nice-to-have; the gate itself never depends on it.
    return NextResponse.json({ name: null, reason: "unreachable" });
  }
}
