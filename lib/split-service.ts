import { cleanBillName } from "./split-export";
import { calculateSplit, currencies, type ReceiptItem, type SharedPerson, type SplitView } from "./receipt";

export class SplitError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
type RoomRow = { id: string; host_hash: string; items: string; bill_name:string; expected: number; revision: number };
type PersonRow = { id: string; owner_hash: string; name: string; selections: string; done: number; revision: number };
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validRoomId(value: unknown): string {
  if (typeof value !== "string" || !idPattern.test(value)) throw new SplitError("This split link is invalid.", 404);
  return value;
}
function nameValue(value: unknown) {
  if (typeof value !== "string") throw new SplitError("Enter your name.");
  const name = value.trim().normalize("NFKC");
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) throw new SplitError("Use a name between 1 and 40 characters.");
  return name;
}
function billNameValue(value:unknown){
 if(value===undefined)return "";
 if(typeof value!=="string"||value.length>80||/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value))throw new SplitError("Use a bill name up to 80 characters.");
 return cleanBillName(value);
}
function expectedValue(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 30) throw new SplitError("Group size must be between 1 and 30.");
  return value;
}
function version(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new SplitError("Reload this split before saving.", 409);
  return value;
}
function itemValues(value: unknown): ReceiptItem[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw new SplitError("Use between 1 and 100 items.");
  const ids = new Set<string>();
  const currency = value[0]?.currency ?? "USD";
  if (!currencies.includes(currency)) throw new SplitError("Unsupported currency.");
  return value.map(row => {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(row.id) || ids.has(row.id) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 120 || typeof row.detail !== "string" || row.detail.length > 200 || !Number.isSafeInteger(row.beforeTax) || row.beforeTax < 0 || row.beforeTax > 10000000 || !Number.isSafeInteger(row.afterTax) || row.afterTax < row.beforeTax || row.afterTax - row.beforeTax > 10000000) throw new SplitError("Invalid receipt item. Check names, prices and tax amounts.");
    if ((row.currency ?? "USD") !== currency || (row.chargeKind !== undefined && (!["service","tip"].includes(row.chargeKind) || row.splitEvenly !== true || row.beforeTax !== 0))) throw new SplitError("Invalid currency or fee.");
    ids.add(row.id);
    return { id: row.id, name: row.name.trim(), detail: row.detail.trim(), beforeTax: row.beforeTax, afterTax: row.afterTax, ...(row.splitEvenly === true ? { splitEvenly: true as const } : {}), ...(row.currency !== undefined ? {currency: row.currency} : {}), ...(row.chargeKind ? {chargeKind: row.chargeKind} : {}) };
  });
}
export async function splitActor(db: D1Database, id: string, device: string) {
  const linked = await db.prepare(
    "SELECT p.owner_hash FROM split_devices d JOIN participants p ON p.id = d.participant_id AND p.room_id = d.room_id WHERE d.room_id = ? AND d.device_hash = ?",
  ).bind(id, device).first<{ owner_hash: string }>();
  return linked?.owner_hash ?? device;
}

export async function recoverSplit(db: D1Database, id: string, device: string, payload: Record<string, unknown>) {
  const name = nameValue(payload.name).toLowerCase();
  const invalid = new SplitError("No matching participant. Enter the name you used to join.", 403);
  const [, matched] = await db.batch([
    db.prepare(
      `INSERT INTO split_devices (room_id, device_hash, participant_id)
       SELECT room_id, ?, id FROM participants
       WHERE room_id = ? AND name_key = ?
         AND NOT EXISTS (SELECT 1 FROM participants WHERE room_id = ? AND owner_hash = ?)
       ON CONFLICT (room_id, device_hash) DO NOTHING`,
    ).bind(device, id, name, id, device),
    db.prepare(
      `SELECT p.owner_hash FROM participants p
       WHERE p.room_id = ? AND p.name_key = ?
         AND (p.owner_hash = ? OR EXISTS (
           SELECT 1 FROM split_devices d WHERE d.room_id = p.room_id AND d.device_hash = ? AND d.participant_id = p.id
         ))`,
    ).bind(id, name, device, device),
  ]);
  const participant = matched.results[0] as { owner_hash: string } | undefined;
  if (!participant) throw invalid;
  return readSplit(db, id, participant.owner_hash);
}

export async function readSplit(db: D1Database, id: string, actor: string): Promise<SplitView> {
  validRoomId(id);
  // A transactional batch keeps the room revision and participant snapshot consistent.
  const [rooms, members] = await db.batch([
    db.prepare("SELECT id, host_hash, items, bill_name, expected, revision FROM splits WHERE id = ?").bind(id),
    db.prepare("SELECT id, owner_hash, name, selections, done, revision FROM participants WHERE room_id = ? ORDER BY created_at, id").bind(id),
  ]);
  const room = rooms.results[0] as RoomRow | undefined;
  if (!room) throw new SplitError("This split was not found. Check the link with your host.", 404);
  const rows = members.results as PersonRow[];
  const people: SharedPerson[] = rows.map(row => ({ id: row.id, name: row.name, selections: JSON.parse(row.selections), done: !!row.done, revision: row.revision }));
  const items: ReceiptItem[] = JSON.parse(room.items);
  return { id, expected: room.expected, revision: room.revision, items, billName:room.bill_name, people,
    meId: rows.find(row => row.owner_hash === actor)?.id ?? null, isHost: room.host_hash === actor,
    ...calculateSplit(items, people, room.expected) };
}

export async function mutateSplit(db: D1Database, actor: string, payload: Record<string, unknown>): Promise<SplitView> {
  const id = validRoomId(payload.roomId);
  const action = payload.action;
  if (action === "create") {
    const name = nameValue(payload.name), expected = expectedValue(payload.expected);
    const items = itemValues(payload.items),billName=billNameValue(payload.billName);
    const existing = await db.prepare("SELECT host_hash FROM splits WHERE id = ?").bind(id).first<{ host_hash: string }>();
    if (existing) {
      if (existing.host_hash !== actor) throw new SplitError("Please start a new split.", 409);
      return readSplit(db, id, actor); // Safe recovery after a lost create response.
    }
    const recent = await db.prepare("SELECT count(*) AS n FROM splits WHERE host_hash = ? AND created_at > ?").bind(actor, Date.now() - 3600000).first<{ n: number }>();
    if ((recent?.n ?? 0) >= 20) throw new SplitError("Too many new splits. Please try again later.", 429);
    await db.batch([
      db.prepare("INSERT INTO splits (id, host_hash, items, bill_name, expected, revision, created_at) VALUES (?, ?, ?, ?, ?, 0, ?) ON CONFLICT(id) DO NOTHING").bind(id, actor, JSON.stringify(items), billName, expected, Date.now()),
      db.prepare("INSERT INTO participants (id, room_id, owner_hash, name, name_key, selections, done, revision, created_at) SELECT ?, id, ?, ?, ?, '[]', 0, 0, ? FROM splits WHERE id = ? AND host_hash = ? ON CONFLICT(room_id, owner_hash) DO NOTHING").bind(crypto.randomUUID(), actor, name, name.toLowerCase(), Date.now(), id, actor),
    ]);
    return readSplit(db, id, actor);
  }

  const state = await readSplit(db, id, actor);
  if (action === "rename") {
    if (!state.isHost) throw new SplitError("Only the host can rename the bill.",403);
    const billName=billNameValue(payload.billName),revision=version(payload.revision);
    const result=await db.prepare("UPDATE splits SET bill_name = ?, revision = revision + 1 WHERE id = ? AND host_hash = ? AND revision = ?").bind(billName,id,actor,revision).run();
    if(!result.meta.changes)throw new SplitError("This bill changed in another tab. Refresh before saving.",409);
    return readSplit(db,id,actor);
  }
  if (action === "items") {
    if (!state.isHost) throw new SplitError("Only the host can edit receipt items.", 403);
    const items = itemValues(payload.items), revision = version(payload.revision), encoded = JSON.stringify(items);
    const [, result] = await db.batch([
      db.prepare("UPDATE participants SET selections = '[]', done = 0, revision = revision + 1 WHERE room_id = ? AND EXISTS (SELECT 1 FROM splits WHERE id = ? AND revision = ? AND host_hash = ?)").bind(id, id, revision, actor),
      db.prepare("UPDATE splits SET items = ?, revision = revision + 1 WHERE id = ? AND host_hash = ? AND revision = ?").bind(encoded, id, actor, revision),
    ]);
    if (!result.meta.changes) throw new SplitError("This bill changed in another tab. Refresh before saving your edits.", 409);
    return readSplit(db, id, actor);
  }
  if (action === "join") {
    if (state.meId) return state;
    const name = nameValue(payload.name);
    const [insert] = await db.batch([
      db.prepare("INSERT INTO participants (id, room_id, owner_hash, name, name_key, selections, done, revision, created_at) SELECT ?, id, ?, ?, ?, '[]', 0, 0, ? FROM splits WHERE id = ? AND (SELECT count(*) FROM participants WHERE room_id = ?) < expected AND NOT EXISTS (SELECT 1 FROM split_devices WHERE room_id = ? AND device_hash = ?) ON CONFLICT DO NOTHING").bind(crypto.randomUUID(), actor, name, name.toLowerCase(), Date.now(), id, id, id, actor),
      db.prepare("UPDATE splits SET revision = revision + 1 WHERE id = ?").bind(id),
    ]);
    const next = await readSplit(db, id, actor);
    if (!insert.meta.changes && !next.meId) throw new SplitError(next.people.length >= next.expected ? "This split is full. Ask the host to increase the group size." : "That name is taken. Add an initial or choose another name.", 409);
    return next;
  }
  if (action === "size") {
    if (!state.isHost) throw new SplitError("Only the host can change the group size.", 403);
    const expected = expectedValue(payload.expected), revision = version(payload.revision);
    const result = await db.prepare("UPDATE splits SET expected = ?, revision = revision + 1 WHERE id = ? AND host_hash = ? AND revision = ? AND ? >= (SELECT count(*) FROM participants WHERE room_id = ?)").bind(expected, id, actor, revision, expected, id).run();
    if (!result.meta.changes) throw new SplitError("Group size cannot be smaller than the joined group. Refresh and try again.", 409);
    return readSplit(db, id, actor);
  }
  if (action !== "select" && action !== "complete" && action !== "reopen") throw new SplitError("Unknown action.");
  const me = state.people.find(person => person.id === state.meId);
  if (!me) throw new SplitError("Join this split before choosing items.", 403);
  const revision = version(payload.revision);
  let selections = me.selections;
  if (action === "select") {
    if (!Array.isArray(payload.itemIds) || payload.itemIds.length > state.items.length || payload.itemIds.some(id => typeof id !== "string" || !state.items.some(item => item.id === id))) throw new SplitError("Invalid item selection.");
    selections = [...new Set(payload.itemIds as string[])];
  }
  const done = action === "complete" || (action === "select" && me.done) ? 1 : 0;
  // Only this browser's member row is writable. Compare-and-swap prevents stale tab writes.
  const [result] = await db.batch([
    db.prepare("UPDATE participants SET selections = ?, done = ?, revision = revision + 1 WHERE room_id = ? AND owner_hash = ? AND revision = ? AND (? != 'complete' OR done = 0)").bind(JSON.stringify(selections), done, id, actor, revision, action),
    db.prepare("UPDATE splits SET revision = revision + 1 WHERE id = ?").bind(id),
  ]);
  if (!result.meta.changes) throw new SplitError("Your choices changed in another tab. Refresh before editing.", 409);
  return readSplit(db, id, actor);
}
