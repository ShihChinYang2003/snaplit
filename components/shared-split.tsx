"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Link2, Loader2, ReceiptText, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { calculateAllocations, moneyFor, currencyOf, type SplitView, type ReceiptItem } from "@/lib/receipt";
import ItemEditor from "@/components/item-editor";
import {Brand} from "./brand";
import BillSummary from "./bill-summary";
import CopyResult, { ParticipantResult } from "./copy-result";
import { cleanBillName, formatSplitText } from "@/lib/split-export";

const field = "h-11 w-full rounded-xl border border-[#d8e0d6] bg-white px-3 text-base outline-none focus:border-[#527565] focus:ring-4 focus:ring-[#527565]/10";
const panel = "rounded-[24px] border border-[#d8e0d6] bg-white p-5 shadow-[0_12px_40px_rgba(38,61,52,.045)]";
async function fetchJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...options, credentials: "same-origin", cache: "no-store", signal: options.signal ?? AbortSignal.timeout(15000) });
  const body = await response.json().catch(() => ({ error: "Could not reach this split. Please try again." }));
  if (!response.ok) {
    const error = body && typeof body === "object" && "error" in body ? body.error : null;
    throw new Error(typeof error === "string" ? error : "Could not sync. Please try again.");
  }
  return body as T;
}

export default function SharedSplit({ initialItems, initialBillName, roomId, onRoom, onSettle, onLocal }: { initialItems: ReceiptItem[]; initialBillName:string; roomId: string | null; onRoom: (id: string) => void; onSettle: () => void; onLocal: () => void }) {
  const [draftItems, setDraftItems] = useState(initialItems);
  const [state, setState] = useState<SplitView | null>(null);
  const [name, setName] = useState("");
  const [billName,setBillName]=useState(initialBillName);
  const [recovering, setRecovering] = useState(false);
  const [size, setSize] = useState("3");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sync, setSync] = useState<"loading" | "synced" | "offline">("loading");
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const locked = useRef(false);
  const mutation = useRef(0);
  const createId = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const accept = useCallback((next: SplitView) => {
    if (mounted.current) setState(previous => !previous || previous.id !== next.id || next.revision >= previous.revision ? next : previous);
  }, []);

  useEffect(() => {
    if (state) setSize(String(state.expected));
  }, [state?.expected]);
  useEffect(()=>{if(state)setBillName(state.billName??"");},[state?.billName]);
  useEffect(() => {
    if (roomId) { const url = new URL(window.location.href); url.search = ""; url.searchParams.set("room", roomId); url.hash = ""; setShareUrl(url.toString()); }
  }, [roomId]);

  const refresh = useCallback(async () => {
    if (locked.current) return;
    const version = mutation.current;
    try {
      const data = await fetchJson<SplitView>(roomId ? "/api/splits?room=" + encodeURIComponent(roomId) : "/api/splits");
      if (!mounted.current || version !== mutation.current) return;
      if (roomId) accept(data);
      setReady(true); setSync("synced");
    } catch (err) {
      if (mounted.current && version === mutation.current) { setSync("offline"); setError(err instanceof Error ? err.message : "Could not sync. Please try again."); }
    }
  }, [roomId, accept]);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (document.visibilityState === "visible") await refresh();
      if (live && roomId) timer = setTimeout(poll, 5000);
    };
    void poll();
    const wake = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => { live = false; clearTimeout(timer); window.removeEventListener("online", wake); document.removeEventListener("visibilitychange", wake); };
  }, [refresh,roomId]);

  async function act(action: string, data: Record<string, unknown> = {}) {
    if (locked.current) return false;
    locked.current = true; mutation.current += 1; setBusy(true); setError("");
    try {
      if (action === "create" && !createId.current) createId.current = crypto.randomUUID();
      const next = await fetchJson<SplitView>("/api/splits", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Split-Request": "1" },
        body: JSON.stringify({ action, roomId: roomId ?? createId.current, ...data }),
      });
      if (!mounted.current) return false;
      accept(next);
      if (action === "create") onRoom(next.id);
      setSync("synced");
      return true;
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : "Not saved. Please try again.");
      return false;
    } finally {
      locked.current = false;
      if (mounted.current) { setBusy(false); if (roomId) void refresh(); }
    }
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true); setTimeout(() => setCopied(false), 3000); }
    catch { setError("Copy the link from the field below and send it to your group."); }
  }
  function settle() {
    if (!window.confirm("Settle this bill and start a new one? The current share link will remain available.")) return;
    onSettle();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  const breakdowns = useMemo(()=>state?calculateAllocations(state.items,state.people).breakdowns:{},[state?.items,state?.people]);
  const me = state?.people.find(person => person.id === state.meId);
  const total = state?.items.reduce((sum, item) => sum + item.afterTax, 0) ?? 0;
  const money=moneyFor(currencyOf(state?.items??draftItems));
  const disabled = busy || sync !== "synced";

  return <main className="min-h-screen bg-[#fdfdf9] text-[#263d34]">
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-7 sm:py-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><Brand/><p className="mt-1 text-sm text-[#526b5c]">{state?(state.billName||"Shared split"):(initialBillName||"Shared split")} · {currencyOf(state?.items??draftItems)}</p></div>
        <Button variant="outline" className="rounded-xl" onClick={onLocal}>{roomId?"Home":"Single device"}</Button>
      </header>

      {!roomId ? <><p className="mb-3 text-sm">New bill · {draftItems.length} items · {money.format(draftItems.reduce((sum, item) => sum + item.afterTax, 0))}</p><ItemEditor items={draftItems} onSave={items => { setDraftItems(items); return true; }} /></> : state?.isHost ? <ItemEditor items={state.items} disabled={disabled} onSave={(items, original) => { if (JSON.stringify(original) !== JSON.stringify(state.items)) { setError("Receipt items changed while you were editing. Cancel and reopen Edit items to load the latest bill."); return false; } return act("items", { items, revision: state.revision }); }} /> : null}


      {(error || sync === "offline") && <div role="alert" className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><p>{error || "Connection lost. Displaying the last saved version."}</p><Button variant="outline" className="mt-2" onClick={() => { setError(""); void refresh(); }}>Retry sync</Button></div>}

      {!roomId ? <section className={panel + " mx-auto max-w-xl"}>
        <h2 className="text-xl font-bold">Start a shared split</h2>

        <form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); void act("create", { name, expected: Number(size), items: draftItems, billName:cleanBillName(billName) }); }}>
          <input aria-label="Bill name (optional)" maxLength={80} placeholder="Bill name (optional)" value={billName} onChange={e=>setBillName(e.target.value)} className={field}/>
          <label className="block text-sm font-semibold">Your name<input required maxLength={40} value={name} onChange={event => setName(event.target.value)} className={field + " mt-2"} autoComplete="given-name" placeholder="e.g. Christine" /></label>
          <label className="block text-sm font-semibold">Total people, including you<input required type="number" min={1} max={30} step={1} value={size} onChange={event => setSize(event.target.value)} className={field + " mt-2"} /></label>

          <Button type="submit" disabled={!ready || disabled || !draftItems.length} className="h-12 w-full rounded-xl text-base">{busy ? <Loader2 className="animate-spin" /> : <Link2 />}Create shared split</Button>
        </form>
        <p className="mt-4 text-sm leading-6 text-[#526b5c]">Anyone with the link can see the receipt and group. Share it only with your group. Keep cookies enabled to return to your choices.</p>
      </section> : !state ? <section className={panel}><p role="status" className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" />Loading your shared split…</p></section> : <>
        <section className={panel + " mb-5"}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">One link for your group</h2><p className="mt-1 text-sm text-[#526b5c]">{state.people.length}/{state.expected} joined · {state.people.filter(person => person.done).length}/{state.expected} done</p></div><span role="status" className="flex items-center gap-2 text-sm text-[#526b5c]">{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}{busy ? "Saving…" : sync === "synced" ? "Synced" : "Connection lost"}</span></div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row"><input aria-label="Shared split link" readOnly value={shareUrl} onFocus={event => event.target.select()} className={field + " min-w-0 flex-1 text-sm"} /><Button className="h-11 rounded-xl" onClick={copyLink}><Copy className="size-4" />{copied ? "Copied!" : "Copy invite link"}</Button></div>
          <p className="mt-2 text-sm text-[#526b5c]">Anyone with this link can view the bill and resume a participant by name. Share it only with your group.</p>
          <div className="mt-4 flex flex-wrap gap-2">{state.people.map(person => <span key={person.id} className={"flex max-w-full items-center gap-2 rounded-full px-3 py-2 text-sm " + (person.id === state.meId ? "bg-[#e0eadf] text-[#426353]" : "bg-[#f1f4ef] text-[#526b5c]")}>{person.done ? <Check className="size-4 shrink-0" /> : <Users className="size-4 shrink-0" />}<span className="break-words">{person.name}{person.id === state.meId ? " (you)" : ""} · {person.done ? "Done" : "Choosing"}</span></span>)}</div>
          {state.isHost&&<form className="mt-4 flex gap-2" onSubmit={event=>{event.preventDefault();void act("rename",{billName:cleanBillName(billName),revision:state.revision});}}><input aria-label="Bill name (optional)" maxLength={80} placeholder="Bill name (optional)" value={billName} onChange={e=>setBillName(e.target.value)} className={field+" min-w-0 flex-1"}/>{cleanBillName(billName)!==(state.billName??"")&&<Button variant="outline" className="h-11 rounded-xl" type="submit" disabled={disabled}>Save</Button>}</form>}
          {state.isHost && <form className="mt-4 flex flex-wrap items-end gap-2 border-t border-[#e1e7de] pt-4" onSubmit={event => { event.preventDefault(); void act("size", { expected: Number(size), revision: state.revision }); }}><label className="text-sm font-semibold">Total people<input aria-label="Total people" type="number" required min={state.people.length} max={30} value={size} onChange={event => setSize(event.target.value)} className={field + " mt-1 max-w-28"} /></label><Button variant="outline" className="h-11 rounded-xl" type="submit" disabled={disabled || Number(size) === state.expected}>Update group size</Button></form>}
        </section>

        {!me && <section className={panel + " mb-5"}>
          <h2 className="text-lg font-bold">{recovering ? "Continue on this device" : "Join this split"}</h2>
          <p className="mt-1 text-sm text-[#526b5c]">{recovering ? "Enter the name you used to join to continue editing your choices." : "Enter your name to choose your items."}</p>
          <form className="mt-4 space-y-3" onSubmit={event => {
            event.preventDefault();
            void act(recovering ? "recover" : "join", { name });
          }}>
            <input required maxLength={40} aria-label="Your name" placeholder="Your name" value={name} onChange={event => setName(event.target.value)} className={field} autoComplete="given-name" />
            <Button className="h-11 rounded-xl" type="submit" disabled={disabled || (!recovering && state.people.length >= state.expected)}>{recovering ? "Continue editing" : "Join split"}</Button>
          </form>
          {!recovering && state.people.length >= state.expected && <p className="mt-2 text-sm text-amber-800">This split is full.</p>}
          <Button variant="outline" className="mt-3 rounded-xl" disabled={busy} onClick={() => { setRecovering(!recovering); setError(""); }}>{recovering ? "Join as a new participant" : "Already joined on another device?"}</Button>
        </section>}


        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className={panel}><h2 className="text-lg font-bold">{me ? "Choose items for " + me.name : "Receipt items"}</h2>
            <div className="mt-4 space-y-3">{state.items.map(item => {
              if (item.splitEvenly) return <div key={item.id} className="flex justify-between gap-3 rounded-2xl border border-[#e1e7de] p-4"><div><p className="font-semibold">{item.name}</p><p className="text-sm text-[#526b5c]">{item.detail}</p></div><strong>{money.format(item.afterTax)}</strong></div>;
              const selected = state.people.filter(person => person.selections.includes(item.id));
              const checked = !!me?.selections.includes(item.id);
              return <label key={item.id} className={"flex w-full items-start gap-3 rounded-2xl border p-4 " + (checked ? "border-[#527565] bg-[#edf5eb]" : "border-[#e1e7de] bg-white")}>
                <Checkbox aria-label={"Share " + item.name} checked={checked} disabled={!me || disabled} onCheckedChange={value => { if (me) void act("select", { revision: me.revision, itemIds: value === true ? [...me.selections, item.id] : me.selections.filter(id => id !== item.id) }); }} className="mt-1 size-5 shrink-0" />
                <span className="min-w-0 flex-1"><span className="flex flex-wrap items-start justify-between gap-2"><span><span className="block font-semibold">{item.name}</span><span className="text-sm text-[#526b5c]">{item.detail}{item.afterTax!==item.beforeTax ? " · Base "+money.format(item.beforeTax):""}</span></span><span className="text-lg font-bold">{money.format(item.afterTax)}</span></span><span className="mt-3 flex flex-wrap gap-1.5">{selected.length ? selected.map(person => <span key={person.id} className="max-w-full break-words rounded-full border border-[#d8e0d6] bg-white px-2.5 py-1 text-sm text-[#526b5c]">{person.name}</span>) : <span className="rounded-full bg-amber-50 px-2.5 py-1 text-sm text-amber-800">Not selected yet</span>}</span></span>
              </label>;
            })}</div>
            {me?.done ? <p className="mt-4 text-sm text-[#426353]">Done. You can still change your choices to update the split.</p> : me && <Button disabled={disabled} className="mt-4 h-12 w-full rounded-2xl text-base" onClick={() => void act("complete", { revision: me.revision })}>{busy ? "Saving…" : "I'm done"}</Button>}
            <p className="mt-3 text-sm leading-6 text-[#526b5c]">Your choices are saved as you make them.</p>
          </section>

          <aside className="rounded-[24px] bg-[#263d34] p-5 text-white lg:sticky lg:top-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Who owes what</h2></div>
            <div aria-live="polite">{state.totals ? <div className="mt-5 space-y-3">{state.people.map(person => <ParticipantResult key={person.id} items={state.items} name={person.name} billName={state.billName} amount={state.totals![person.id]} breakdown={breakdowns[person.id]} disabled={busy||sync!=="synced"}/>)}<p className="mt-3 text-sm text-white/70">Any rounding difference is shared one cent at a time in join order.</p></div> : <div className="py-8"><Users className="mb-3 size-7 text-[#b9d8bc]" /><p className="font-semibold">{state.allDone ? "A few items still need someone" : "Waiting for everyone"}</p><p className="mt-2 text-sm leading-6 text-white/70">{state.people.length < state.expected ? (state.expected - state.people.length) + " more to join. " : ""}{state.allDone ? "Select the remaining items to update the amounts." : "Amounts appear after all " + state.expected + " people join, finish, and every item is assigned."}</p></div>}</div>
            {state.unclaimed.length > 0 && <p className="mt-2 rounded-xl bg-amber-300/15 p-3 text-sm text-amber-100">{state.unclaimed.length} unselected item(s) · {money.format(state.items.filter(item => state.unclaimed.includes(item.id)).reduce((sum, item) => sum + item.afterTax, 0))}</p>}
            <BillSummary items={state.items} dark/>
            {state.totals && <CopyResult disabled={busy||sync!=="synced"} text={formatSplitText(state.items,state.people.map(person=>({name:person.name,amount:state.totals![person.id]})),state.billName)} />}
            {state.totals && <Button onClick={settle} className="mt-5 h-12 w-full rounded-2xl bg-white text-[#263d34] hover:bg-[#e0eadf]"><RefreshCw className="size-4" />Settle &amp; start new</Button>}
          </aside>
        </div>
      </>}
    </div>
  </main>;
}
