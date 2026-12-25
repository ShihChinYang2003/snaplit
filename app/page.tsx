"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Plus, ReceiptText, RotateCcw, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import ItemEditor from "@/components/item-editor";
import SharedSplit from "@/components/shared-split";
import ReceiptIntake from "@/components/receipt-intake";
import {Brand,Splash} from "@/components/brand";
import BillSummary from "@/components/bill-summary";
import CopyResult, { ParticipantResult } from "@/components/copy-result";
import { cleanBillName, formatSplitText } from "@/lib/split-export";
import { calculateAllocations, currencyOf, moneyFor, type ReceiptItem } from "@/lib/receipt";

const initialPeople = ["You"];
const initialClaims: Record<string, string[]> = {};
const localStorageKey = "snaplit-local-v2";
const recentKey = "snaplit-recent-rooms";
function readSaved(){try{const v=localStorage.getItem(localStorageKey);if(v){const d=JSON.parse(v);if(Array.isArray(d.items)&&d.items.length)return d;}}catch{}return null;}

const displayName = (name: string) => name === "\u4f60" ? "You" : name;

function LocalSplit({ initialItems, initialBillName, resume, onShare, onHome, onSettle }: { initialItems:ReceiptItem[];initialBillName:string;resume:boolean;onShare: (items: ReceiptItem[],billName:string) => void;onHome:()=>void;onSettle:()=>void }) {
  const [items, setItems] = useState(initialItems);
  const [billName,setBillName]=useState(initialBillName);
  const money=moneyFor(currencyOf(items));
  const [people, setPeople] = useState(initialPeople);
  const [activePerson, setActivePerson] = useState(initialPeople[0]);
  const [claims, setClaims] = useState<Record<string, string[]>>(initialClaims);
  const [done, setDone] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const parsed = resume ? readSaved() : null;
    if (parsed) try {
      if (Array.isArray(parsed.items) && parsed.items.length) setItems(parsed.items);
      setPeople(parsed.people ?? initialPeople); setActivePerson(parsed.activePerson ?? initialPeople[0]);
      setClaims(parsed.claims ?? initialClaims); setDone(parsed.done ?? []);setBillName(cleanBillName(parsed.billName));
    } catch {}
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (hydrated) try{window.localStorage.setItem(localStorageKey, JSON.stringify({ items, people, activePerson, claims, done, billName:cleanBillName(billName) }));}catch{}
  }, [items, people, activePerson, claims, done, hydrated,billName]);

  const {totals,breakdowns} = useMemo(()=>calculateAllocations(items,people.map(id=>({id,selections:items.filter(item=>(claims[item.id]??[]).includes(id)).map(item=>item.id)}))),[people,claims,items]);
  const allDone = people.length > 0 && people.every((person) => done.includes(person));
  const unclaimed = items.filter((item) => !item.splitEvenly && !(claims[item.id] ?? []).length);
  const beforeTaxTotal = items.reduce((sum, item) => sum + item.beforeTax, 0);
  const receiptTotal = items.reduce((sum, item) => sum + item.afterTax, 0);
  const assignedTotal = items.reduce((sum, item) => sum + (item.splitEvenly || (claims[item.id] ?? []).length ? item.afterTax : 0), 0);

  function toggleClaim(itemId: string) {
    setClaims((current) => {
      const selected = current[itemId] ?? [];
      return { ...current, [itemId]: selected.includes(activePerson) ? selected.filter((p) => p !== activePerson) : [...selected, activePerson] };
    });
  }
  function addPerson(event: React.FormEvent) {
    event.preventDefault(); const name = newName.trim();
    if (!name || people.includes(name)) return;
    setPeople((current) => [...current, name]); setActivePerson(name); setNewName("");
  }
  function removePerson(person: string) {
    if (people.length === 1) return;
    const nextPeople = people.filter((name) => name !== person);
    setPeople(nextPeople); setActivePerson((current) => current === person ? nextPeople[0] : current);
    setDone((current) => current.filter((name) => name !== person));
    setClaims((current) => Object.fromEntries(Object.entries(current).map(([id, selected]) => [id, selected.filter((name) => name !== person)])));
  }
  function reset() {
    setPeople(initialPeople); setActivePerson(initialPeople[0]); setClaims(Object.fromEntries(items.map(item => [item.id, []]))); setDone([]);

  }
  function settle() {
    if (!window.confirm("Settle this bill and start a new one?")) return;
    try{window.localStorage.removeItem(localStorageKey);}catch{}onSettle();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return <main className="min-h-screen bg-[#fdfdf9] text-[#263d34]">
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-7 sm:py-8">
      <header className="mb-5 flex items-center justify-between gap-4">
        <div><Brand/><p className="mt-1 text-sm text-[#526b5c]">{currencyOf(items)} · {money.format(receiptTotal)}</p></div>
        <div className="flex gap-2"><Button variant="ghost" size="icon" onClick={()=>{if(window.confirm("Reset selections?"))reset();}} aria-label="Reset all selections"><RotateCcw className="size-4" /></Button><Button variant="outline" onClick={onHome}>Home</Button></div>
      </header>
      <input aria-label="Bill name (optional)" placeholder="Bill name (optional)" maxLength={80} value={billName} onChange={e=>setBillName(e.target.value)} className="mb-4 h-11 w-full rounded-xl border border-[#d8e0d6] bg-white px-3 text-base outline-none focus:border-[#527565]"/>
      <ItemEditor items={items} onSave={next => { setItems(next); setClaims(Object.fromEntries(next.map(item => [item.id, []]))); setDone([]); return true; }} />


      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c5d7c8] bg-[#e0eadf] p-4"><span className="font-semibold">Split on separate phones</span><Button onClick={() => onShare(items,cleanBillName(billName))} className="h-11 rounded-xl">Share across devices</Button></div>

      <section className="mb-5 rounded-[24px] border border-[#d8e0d6] bg-white p-4 shadow-[0_12px_40px_rgba(38,61,52,.045)] sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3"><div className="flex items-center gap-2 font-semibold"><Users className="size-4 text-[#527565]" />Who is choosing?</div><span className="text-sm text-[#526b5c]">{done.length}/{people.length} done</span></div>
        <div className="scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 pb-2">
          {people.map((person) => {
            const isActive = activePerson === person, isDone = done.includes(person);
            return <button key={displayName(person)} onClick={() => setActivePerson(person)} className={"group flex min-w-fit items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold transition " + (isActive ? "border-[#527565] bg-[#e0eadf] text-[#426353]" : "border-[#d8e0d6] bg-white text-[#526b5c] hover:border-[#a5bba9]")}>
              <span className={"grid size-6 place-items-center rounded-full text-xs " + (isActive ? "bg-[#527565] text-white" : "bg-[#e8eee5]")}>{isDone ? <Check className="size-3.5" /> : displayName(person).slice(0, 1).toUpperCase()}</span>{displayName(person)}
              <span role="button" tabIndex={0} aria-label={"Remove " + displayName(person)} onClick={(event) => { event.stopPropagation(); removePerson(person); }} onKeyDown={(event) => { if (event.key === "Enter") removePerson(person); }} className="ml-0.5 grid size-5 place-items-center rounded-full opacity-45 hover:bg-white hover:opacity-100"><X className="size-3" /></span>
            </button>;
          })}
        </div>
        <form onSubmit={addPerson} className="mt-2 flex gap-2"><label className="sr-only" htmlFor="new-person">Add a name</label><input id="new-person" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Add a name" className="h-10 min-w-0 flex-1 rounded-xl border border-[#d8e0d6] bg-[#f7f9f4] px-3 text-base outline-none transition focus:border-[#527565] focus:ring-4 focus:ring-[#527565]/10" /><Button type="submit" className="h-10 rounded-xl bg-[#263d34] px-4 hover:bg-[#426353]"><Plus className="size-4" />Add</Button></form>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-[24px] border border-[#d8e0d6] bg-white p-4 shadow-[0_12px_40px_rgba(38,61,52,.045)] sm:p-5">
          <div className="mb-4"><h2 className="text-lg font-bold">Choose items for {displayName(activePerson)}</h2></div>
          <div className="space-y-3">{items.map((item) => {
            if (item.splitEvenly) return <div key={item.id} className="flex justify-between gap-3 rounded-2xl border border-[#e1e7de] p-4"><div><p className="font-semibold">{item.name}</p><p className="text-sm text-[#526b5c]">{item.detail}</p></div><strong>{money.format(item.afterTax)}</strong></div>;
            const selected = claims[item.id] ?? [], checked = selected.includes(activePerson);
            return <button key={item.id} type="button" onClick={() => toggleClaim(item.id)} className={"w-full rounded-2xl border p-4 text-left transition " + (checked ? "border-[#527565] bg-[#edf5eb]" : "border-[#e1e7de] bg-white hover:border-[#abc2ad]")}>
              <div className="flex items-start gap-3"><Checkbox checked={checked} tabIndex={-1} aria-hidden="true" className="mt-1 size-5 border-[#a5bba9] data-[state=checked]:border-[#527565] data-[state=checked]:bg-[#527565]" /><div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3"><div><p className="font-semibold leading-6">{item.name}</p><p className="text-sm text-[#6e8075]">{item.detail}{item.afterTax!==item.beforeTax ? " · Base "+money.format(item.beforeTax):""}</p></div><p className="shrink-0 text-lg font-bold tracking-[-0.02em]">{money.format(item.afterTax)}</p></div>
                <div className="mt-3 flex min-h-6 flex-wrap gap-1.5">{selected.length ? selected.map((person) => <span key={displayName(person)} className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#526b5c] shadow-[inset_0_0_0_1px_#d8e0d6]">{displayName(person)}</span>) : <span className="rounded-full bg-[#fff4dd] px-2.5 py-1 text-xs font-semibold text-[#9a5b00]">Not selected yet</span>}</div>
              </div></div>
            </button>;
          })}</div>
          {done.includes(activePerson) ? <p className="mt-4 text-sm text-[#426353]">Done. You can still change your choices to update the split.</p> : <Button onClick={() => setDone((current) => current.includes(activePerson) ? current : [...current, activePerson])} className="mt-4 h-12 w-full rounded-2xl bg-[#527565] text-base hover:bg-[#426353]">I'm done</Button>}
        </section>

        <aside className="sticky top-5 rounded-[24px] bg-[#263d34] p-5 text-white shadow-[0_18px_48px_rgba(38,61,52,.12)]">
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Who owes what</h2></div>
          {!allDone ? <div className="py-10 text-center"><div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-white/10"><Users className="size-6 text-[#b9d8bc]" /></div><p className="font-semibold">Waiting for everyone</p><p className="mt-2 text-sm leading-6 text-white/60">{people.length - done.length} still to finish. Amounts appear when everyone is done.</p></div> : <div className="mt-5 space-y-3">
            {people.map((person) => <ParticipantResult key={person} items={items} name={displayName(person)} billName={billName} amount={totals[person]} breakdown={breakdowns[person]} remind={unclaimed.length === 0}/>)}
            {unclaimed.length > 0 && <div className="rounded-2xl bg-[#ffca66]/15 px-4 py-3 text-sm text-[#ffd58a]">{unclaimed.length} item(s) still unselected, totaling {money.format(receiptTotal - assignedTotal)}.</div>}
          </div>}
          <BillSummary items={items} dark/>
          {allDone && unclaimed.length === 0 && <CopyResult text={formatSplitText(items,people.map(person=>({name:displayName(person),amount:totals[person]})),billName)} />}
          {allDone && unclaimed.length === 0 && <Button onClick={settle} className="mt-5 h-12 w-full rounded-2xl bg-white text-[#263d34] hover:bg-[#e0eadf]"><RotateCcw className="size-4" />Settle &amp; start new</Button>}
        </aside>
      </div>
    </div>
  </main>;
}

export default function Home(){
 const [loaded,setLoaded]=useState(false),[splash,setSplash]=useState(true);
 const [mode,setMode]=useState<"home"|"local"|"shared">("home");
 const [billName,setBillName]=useState("");
 const [draft,setDraft]=useState<ReceiptItem[]>([]),[resume,setResume]=useState(false),[saved,setSaved]=useState(false);
 const [rooms,setRooms]=useState<string[]>([]),[roomId,setRoomId]=useState<string|null>(null);
 const readRooms=()=>{try{const a=JSON.parse(localStorage.getItem(recentKey)??"[]");return Array.isArray(a)?a.filter((x:unknown)=>typeof x==="string"&&/^[0-9a-f-]{36}$/.test(x)).slice(0,10):[];}catch{return [];}};
 function remember(id:string){const next=[id,...readRooms().filter((r:string)=>r!==id)].slice(0,10);try{localStorage.setItem(recentKey,JSON.stringify(next));}catch{}setRooms(next);}
 useEffect(()=>{
   const readUrl=()=>{const room=new URL(location.href).searchParams.get("room");setRoomId(room);setMode(room?"shared":"home");setSaved(!!readSaved());setRooms(readRooms());setLoaded(true);};
   readUrl();window.addEventListener("popstate",readUrl);
   const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
   let delay=0;try{if(!sessionStorage.getItem("snaplit-visited")&&!reduce){delay=850;sessionStorage.setItem("snaplit-visited","1");}}catch{}
   const timer=setTimeout(()=>setSplash(false),delay);return()=>{clearTimeout(timer);window.removeEventListener("popstate",readUrl);};
 },[]);
 function goHome(){const url=new URL(location.href);url.search="";url.hash="";history.pushState({},"",url);setRoomId(null);setMode("home");setSaved(!!readSaved());setRooms(readRooms());window.scrollTo(0,0);}
 function openRoom(id:string){const url=new URL(location.href);url.search="";url.searchParams.set("room",id);url.hash="";history.pushState({},"",url);remember(id);setRoomId(id);setMode("shared");}
 if(!loaded||splash)return <Splash/>;
 if(mode==="shared")return <SharedSplit key={roomId??"new"} initialItems={draft} initialBillName={billName} roomId={roomId} onRoom={openRoom} onSettle={goHome} onLocal={()=>{if(!roomId&&draft.length){setMode("local");setResume(false);}else goHome();}}/>;
 if(mode==="local")return <LocalSplit initialItems={draft} initialBillName={billName} resume={resume} onShare={(items,title)=>{setDraft(items);setBillName(title);setMode("shared");}} onHome={goHome} onSettle={goHome}/>;
 return <ReceiptIntake saved={saved} rooms={rooms} onRoom={openRoom} onResume={()=>{const d=readSaved();if(d){setDraft(d.items);setBillName(cleanBillName(d.billName));setResume(true);setMode("local");}}} onStart={(items,next,title)=>{if(next==="local"&&saved&&!window.confirm("Replace the current local draft?"))return;setDraft(items);setBillName(title);setResume(false);setMode(next);window.scrollTo(0,0);}}/>;
}
