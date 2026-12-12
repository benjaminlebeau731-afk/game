import { useState, type ReactNode } from "react";
import type { Game } from "../game/Game";
import { BACKPACKS, CHARACTERS, EYEWEAR, HAIR_COLORS, HEADGEAR, OUTFITS, PATCHES, SKIN_TONES, SWATCHES, defaultProfile, type Profile } from "../game/profile";
import { Btn, HazardStripe } from "./Menus";

function Chips({ value, options, onChange }: { value: string; options: { id: string; name: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} className={`border px-3 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors ${value === o.id ? "border-amber-400 bg-amber-400 text-black" : "border-white/20 text-white/70 hover:border-amber-400/60"}`}>
          {o.name}
        </button>
      ))}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.3em] text-white/45">{label}</div>
      {children}
    </div>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="w-20 text-xs font-semibold uppercase tracking-widest text-white/60">{label}</span>
      <div className="flex flex-1 flex-wrap gap-1">
        {SWATCHES.map((c) => (
          <button key={c} onClick={() => onChange(c)} title={c} className={`h-5 w-5 rounded-sm border transition-transform hover:scale-125 ${value.toLowerCase() === c ? "border-white ring-1 ring-amber-400" : "border-black/60"}`} style={{ background: c }} />
        ))}
      </div>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-6 w-8 cursor-pointer border border-white/30 bg-transparent p-0" aria-label={label + " colour"} />
    </div>
  );
}

export function CharacterScreen({ game, profile, onChange, onDone }: { game: Game | null; profile: Profile; onChange: (p: Profile) => void; onDone: () => void }) {
  const [tab, setTab] = useState<"outfit" | "cosmetics">("outfit");
  const [zoom, setZoom] = useState(3.8);
  const def = CHARACTERS.find((c) => c.id === profile.character) ?? CHARACTERS[0];
  const soldier = def.model === "soldier";
  const set = (patch: Partial<Profile>) => onChange({ ...profile, ...patch });
  const setColor = (k: keyof Profile["colors"], v: string) => set({ colors: { ...profile.colors, [k]: v }, outfit: "custom" });
  let drag = false;

  return (
    <div className="menu-in absolute inset-0 z-20 flex font-display text-white">
      {/* left: operators */}
      <div className="pointer-events-auto relative flex w-[340px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-white/10 bg-gradient-to-r from-black/85 to-black/40 p-6 backdrop-blur-sm">
        <HazardStripe className="absolute left-0 top-0" />
        <div className="mt-2 text-xs font-semibold uppercase tracking-[0.5em] text-amber-300">Operator</div>
        <h2 className="-mt-1 text-4xl font-bold uppercase tracking-[0.18em]">Character</h2>
        <Field label="Callsign">
          <input value={profile.name} maxLength={16} onChange={(e) => set({ name: e.target.value.replace(/[^\w \-.]/g, "") })} className="w-full border border-white/25 bg-black/50 px-3 py-2 text-lg font-bold tracking-widest text-amber-200 outline-none focus:border-amber-400" />
        </Field>
        <div className="flex flex-col gap-2">
          {CHARACTERS.map((c) => (
            <button
              key={c.id}
              onClick={() => set({ character: c.id, colors: { ...c.defaults }, outfit: "custom" })}
              className={`group border p-3 text-left transition-all ${profile.character === c.id ? "border-amber-400 bg-amber-400/15" : "border-white/15 bg-white/[0.03] hover:border-amber-400/50"}`}
            >
              <div className="flex items-baseline justify-between">
                <span className="text-xl font-bold uppercase tracking-[0.2em]">{c.name}</span>
                <span className="text-[11px] font-semibold uppercase tracking-[0.3em] text-amber-300/80">{c.role}</span>
              </div>
              <div className="text-sm text-white/55">{c.blurb}</div>
            </button>
          ))}
        </div>
        <div className="mt-auto flex flex-col gap-2 pt-4">
          <Btn small onClick={() => onChange({ ...defaultProfile(), name: profile.name, cid: profile.cid })}>Reset look</Btn>
        </div>
      </div>

      {/* centre: drag to rotate */}
      <div
        className="pointer-events-auto relative flex-1 cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          drag = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag) game?.stageRotate(e.movementX);
        }}
        onPointerUp={() => (drag = false)}
        onWheel={(e) => {
          game?.stageZoom(e.deltaY);
          setZoom((z) => Math.max(1.5, Math.min(6, z + e.deltaY * 0.003)));
        }}
      >
        <div className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 text-center">
          <div className="text-5xl font-bold uppercase tracking-[0.25em] drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)]">{def.name}</div>
          <div className="text-sm font-semibold uppercase tracking-[0.5em] text-amber-300">{profile.name}</div>
        </div>
        <div className="pointer-events-auto absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3" onPointerDown={(e) => e.stopPropagation()}>
          <div className="flex items-center gap-3 rounded-sm border border-white/15 bg-black/55 px-4 py-2 backdrop-blur-sm">
            <span className="text-[11px] font-semibold uppercase tracking-[0.3em] text-white/50">Zoom</span>
            <input
              type="range"
              min={1.5}
              max={6}
              step={0.05}
              value={7.5 - zoom}
              onChange={(e) => {
                const z = 7.5 - Number(e.target.value);
                setZoom(z);
                game?.setStageZoom(z);
              }}
              className="w-44 accent-amber-400"
            />
            <button className="border border-white/20 px-2 py-0.5 text-xs font-bold uppercase tracking-widest text-white/70 hover:border-amber-400" onClick={() => (setZoom(1.7), game?.setStageZoom(1.7))}>
              Head
            </button>
            <button className="border border-white/20 px-2 py-0.5 text-xs font-bold uppercase tracking-widest text-white/70 hover:border-amber-400" onClick={() => (setZoom(3.8), game?.setStageZoom(3.8))}>
              Full
            </button>
          </div>
          <div className="text-[11px] uppercase tracking-[0.35em] text-white/35">Drag to rotate · Scroll to zoom</div>
        </div>
      </div>

      {/* right: customisation */}
      <div className="pointer-events-auto relative flex w-[380px] shrink-0 flex-col border-l border-white/10 bg-gradient-to-l from-black/85 to-black/40 p-6 backdrop-blur-sm">
        <div className="mb-4 flex gap-1.5">
          {(["outfit", "cosmetics"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 border py-2 text-sm font-bold uppercase tracking-[0.25em] transition-colors ${tab === t ? "border-amber-400 bg-amber-400 text-black" : "border-white/20 text-white/70 hover:border-amber-400/60"}`}>
              {t}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === "outfit" ? (
            <>
              <Field label="Outfit preset">
                <div className="grid grid-cols-3 gap-1.5">
                  {OUTFITS.map((o) => (
                    <button key={o.id} onClick={() => set({ outfit: o.id, colors: { ...o.colors } })} className={`border p-1.5 text-left transition-colors ${profile.outfit === o.id ? "border-amber-400 bg-amber-400/15" : "border-white/15 hover:border-amber-400/50"}`}>
                      <div className="mb-1 flex h-3">
                        {[o.colors.primary, o.colors.secondary, o.colors.gear, o.colors.helmet].map((c, i) => (
                          <span key={i} className="flex-1" style={{ background: c }} />
                        ))}
                      </div>
                      <div className="text-xs font-bold uppercase tracking-widest">{o.name}</div>
                    </button>
                  ))}
                </div>
              </Field>
              <Field label="Clothing colours">
                <ColorRow label={soldier ? "Jacket" : "Armour"} value={profile.colors.primary} onChange={(c) => setColor("primary", c)} />
                <ColorRow label={soldier ? "Trousers" : "Legs"} value={profile.colors.secondary} onChange={(c) => setColor("secondary", c)} />
                <ColorRow label="Gear" value={profile.colors.gear} onChange={(c) => setColor("gear", c)} />
                <ColorRow label={soldier ? "Headgear" : "Visor"} value={profile.colors.helmet} onChange={(c) => setColor("helmet", c)} />
              </Field>
            </>
          ) : (
            <>
              {soldier && (
                <>
                  <Field label="Headgear">
                    <Chips value={profile.headgear} options={HEADGEAR} onChange={(v) => set({ headgear: v })} />
                  </Field>
                  <Field label="Skin tone">
                    <div className="flex gap-2">
                      {SKIN_TONES.map((c, i) => (
                        <button key={c} onClick={() => set({ skin: i })} className={`h-7 w-7 rounded-full border-2 ${profile.skin === i ? "border-amber-400" : "border-black/50"}`} style={{ background: c }} />
                      ))}
                    </div>
                  </Field>
                  <Field label="Hair">
                    <div className="flex gap-2">
                      {HAIR_COLORS.map((c, i) => (
                        <button key={c} onClick={() => set({ hair: i })} className={`h-7 w-7 rounded-full border-2 ${profile.hair === i ? "border-amber-400" : "border-black/50"}`} style={{ background: c }} />
                      ))}
                    </div>
                  </Field>
                </>
              )}
              <Field label="Eyewear">
                <Chips value={profile.eyewear} options={EYEWEAR} onChange={(v) => set({ eyewear: v })} />
              </Field>
              <Field label="Backpack">
                <Chips value={profile.backpack} options={BACKPACKS} onChange={(v) => set({ backpack: v })} />
              </Field>
              <Field label="Chest patch">
                <Chips value={profile.patch} options={PATCHES} onChange={(v) => set({ patch: v })} />
              </Field>
              {!soldier && <div className="text-xs text-white/40">Armoured suits have an integrated helmet – headgear, skin and hair apply to Ranger and Scout.</div>}
            </>
          )}
        </div>
        <div className="mt-4 flex gap-3">
          <Btn primary onClick={onDone}>Save & back</Btn>
        </div>
        <div className="mt-2 text-[11px] uppercase tracking-[0.25em] text-white/35">Saved automatically · shown to your party in the lobby and in matches</div>
      </div>
    </div>
  );
}
