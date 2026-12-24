import { getD1 } from "@/db/raw";
import { mutateSplit, readSplit, recoverSplit, splitActor, SplitError, validRoomId } from "@/lib/split-service";

export const dynamic = "force-dynamic";
const cookieName = "split_device";
async function identity(request: Request) {
  const existing = request.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(cookieName + "="))?.slice(cookieName.length + 1);
  const token = existing && /^[a-f0-9]{64}$/.test(existing) ? existing : Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const actor = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  const cookie = existing === token ? null : cookieName + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000" + (new URL(request.url).protocol === "https:" ? "; Secure" : "");
  return { actor, cookie, established: existing === token };
}
function response(body: unknown, status = 200, cookie?: string | null) {
  return Response.json(body, { status, headers: {
    "Cache-Control": "no-store, private", "Vary": "Cookie", "Referrer-Policy": "no-referrer",
    ...(cookie ? { "Set-Cookie": cookie } : {}),
  } });
}
function failure(error: unknown) {
  if (error instanceof SplitError) return response({ error: error.message }, error.status);
  console.error("Split storage request failed", error instanceof Error ? error.message : "Unknown error");
  return response({ error: "Could not sync this split. Your last saved choices are safe. Please try again." }, 503);
}
export async function GET(request: Request) {
  try {
    const { actor, cookie } = await identity(request);
    const id = new URL(request.url).searchParams.get("room");
    if (!id) return response({ ready: true }, 200, cookie);
    const roomId = validRoomId(id), db = getD1();
    return response(await readSplit(db, roomId, await splitActor(db, roomId, actor)), 200, cookie);
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    // A custom header plus JSON requires a same-origin browser request; no CORS is enabled.
    if (request.headers.get("X-Split-Request") !== "1" || !request.headers.get("Content-Type")?.startsWith("application/json") || request.headers.get("Sec-Fetch-Site") === "cross-site") return response({ error: "Open the split page to make changes." }, 403);
    if (Number(request.headers.get("Content-Length") ?? 0) > 60000) return response({ error: "Request is too large." }, 413);
    const { actor, established } = await identity(request);
    if (!established) return response({ error: "Enable cookies and reload before joining." }, 401);
    const raw = await request.text();
    if (raw.length > 60000) return response({ error: "Request is too large." }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return response({ error: "Invalid request." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return response({ error: "Invalid request." }, 400);
    const roomId = validRoomId(body.roomId), db = getD1();
    if (body.action === "recover") return response(await recoverSplit(db, roomId, actor, body));
    const member = body.action === "create" ? actor : await splitActor(db, roomId, actor);
    return response(await mutateSplit(db, member, body));
  } catch (error) { return failure(error); }
}
