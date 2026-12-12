import { useState, type ReactNode } from "react";
import type { GameMode, GameStatus, Settings, ShopItem, Snapshot } from "../game/types";

export function Btn({ children, onClick, primary, disabled, small }: { children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; small?: boolean }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`group relative overflow-hidden whitespace-nowrap border font-display font-bold uppercase tracking-[0.25em] transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
        small ? "px-4 py-2 text-sm" : "px-8 py-3.5 text-lg"
      } ${
        primary
          ? "border-amber-400 bg-amber-400 text-black hover:bg-amber-300 hover:shadow-[0_0_30px_rgba(251,191,36,0.5)]"
          : "border-white/25 bg-black/40 text-white/90 hover:border-amber-400 hover:bg-amber-400/10 hover:text-amber-200"
      } [clip-path:polygon(0_0,calc(100%-14px)_0,100%_14px,100%_100%,14px_100%,0_calc(100%-14px))]`}
    >
      {children}
    </button>
  );
}

export function HazardStripe({ className = "" }: { className?: string }) {
  return <div className={`h-2 w-full ${className}`} style={{ background: "repeating-linear-gradient(-45deg,#f5a524 0 12px,#111 12px 24px)" }} />;
}

export function Loading({ progress, error }: { progress: number; error?: string }) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0c0a] font-display text-white">
      <div className="text-6xl font-bold tracking-[0.35em] text-amber-400">IRON DUST</div>
      <div className="mt-2 text-sm uppercase tracking-[0.5em] text-white/50">Tactical wave defense</div>
      {error ? (
        <div className="mt-10 max-w-md text-center text-red-400">{error}</div>
      ) : (
        <div className="mt-10 h-1.5 w-72 overflow-hidden rounded bg-white/10">
          <div className="h-full bg-amber-400 transition-all" style={{ width: `${Math.max(6, progress * 100)}%` }} />
        </div>
      )}
      <div className="mt-3 text-xs uppercase tracking-[0.4em] text-white/40">{error ? "" : "Loading assets"}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="flex items-center gap-4">
      <span className="w-40 text-sm font-semibold uppercase tracking-widest text-white/70">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-1 flex-1 cursor-pointer accent-amber-400" />
      <span className="w-14 text-right font-mono text-sm text-amber-300">{fmt ? fmt(value) : value}</span>
    </label>
  );
}

export function Seg<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-4">
      <span className="w-40 text-sm font-semibold uppercase tracking-widest text-white/70">{label}</span>
      <div className="flex gap-1">
        {options.map((o) => (
          <button
            key={o.v}
            disabled={disabled}
            onClick={() => onChange(o.v)}
            className={`border px-3 py-1 text-xs font-bold uppercase tracking-widest transition-colors disabled:opacity-40 ${value === o.v ? "border-amber-400 bg-amber-400 text-black" : "border-white/20 text-white/70 hover:border-amber-400/60"}`}
          >
            {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsPanel({ settings, onChange, onBack }: { settings: Settings; onChange: (s: Settings) => void; onBack: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  return (
    <Panel title="Settings" onBack={onBack}>
      <div className="flex w-[560px] max-w-full flex-col gap-5">
        <Slider label="Mouse sensitivity" value={settings.sens} min={0.2} max={3} step={0.05} onChange={(v) => set("sens", v)} fmt={(v) => v.toFixed(2)} />
        <Slider label="Field of view" value={settings.fov} min={60} max={110} step={1} onChange={(v) => set("fov", v)} fmt={(v) => v + "°"} />
        <Seg label="Crosshair" value={settings.crosshair} options={[{ v: "cross", l: "Cross" }, { v: "dot", l: "Dot" }, { v: "circle", l: "Circle" }]} onChange={(v) => set("crosshair", v)} />
        <Seg label="Invert Y" value={settings.invertY ? "on" : "off"} options={[{ v: "off", l: "Off" }, { v: "on", l: "On" }]} onChange={(v) => set("invertY", v === "on")} />
        <Seg label="Show FPS" value={settings.showFps ? "on" : "off"} options={[{ v: "off", l: "Off" }, { v: "on", l: "On" }]} onChange={(v) => set("showFps", v === "on")} />
        <div className="text-xs leading-relaxed text-white/45">Graphics and audio have their own sections in the main menu.</div>
      </div>
    </Panel>
  );
}

const CONTROLS: [string, string][] = [
  ["W A S D", "Move"],
  ["Mouse", "Aim"],
  ["Left click", "Fire"],
  ["Right click", "Aim down sights"],
  ["Shift", "Sprint"],
  ["Ctrl / C", "Crouch"],
  ["Space", "Jump"],
  ["R", "Reload"],
  ["G", "Throw frag grenade"],
  ["1 – 5 / Wheel / Q", "Switch weapon"],
  ["B", "Armory (between waves)"],
  ["P / Esc", "Pause"],
];

export function ControlsPanel({ onBack }: { onBack: () => void }) {
  return (
    <Panel title="Field Manual" onBack={onBack}>
      <div className="grid w-[640px] max-w-full grid-cols-2 gap-x-10 gap-y-2.5">
        {CONTROLS.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 border-b border-white/10 pb-2">
            <span className="rounded-sm border border-white/25 bg-white/5 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">{k}</span>
            <span className="text-sm font-semibold uppercase tracking-wider text-white/80">{v}</span>
          </div>
        ))}
      </div>
      <div className="mt-6 max-w-[640px] text-sm leading-relaxed text-white/60">
        Survive escalating waves. Shoot explosive <span className="text-red-400">red barrels</span> to hurt groups, chain kills for score multipliers and spend credits in the armory between waves. Headshots deal extra damage; every fifth wave brings a Warlord.
      </div>
    </Panel>
  );
}

export function Panel({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="relative border border-white/15 bg-[#0e100c]/95 p-10 shadow-2xl">
        <HazardStripe className="absolute left-0 top-0" />
        <h2 className="mb-8 mt-2 font-display text-4xl font-bold uppercase tracking-[0.25em] text-white">{title}</h2>
        {children}
        <div className="mt-10">
          <Btn onClick={onBack}>← Back</Btn>
        </div>
      </div>
    </div>
  );
}

export function MainMenu({ best, name, onItem }: { best: number; name: string; onItem: (id: string) => void }) {
  const items: { id: string; label: string; sub: string }[] = [
    { id: "play", label: "Play", sub: "Solo wave defense – choose from 7 maps" },
    { id: "multiplayer", label: "Multiplayer", sub: "Host or join a direct peer-to-peer party" },
    { id: "character", label: "Character", sub: "Choose an operator and customise the kit" },
    { id: "settings", label: "Settings", sub: "Controls, sensitivity, field of view" },
    { id: "audio", label: "Audio", sub: "Master, effects, music and ambience" },
    { id: "graphics", label: "Graphics", sub: "Presets from Performance to INSANE" },
    { id: "credits", label: "Credits", sub: "The team and the tech" },
  ];
  const [hover, setHover] = useState(0);
  return (
    <div className="menu-in absolute inset-0 z-20 flex items-center font-display text-white" style={{ background: "linear-gradient(90deg, rgba(4,5,4,0.88) 0%, rgba(4,5,4,0.55) 38%, rgba(4,5,4,0) 70%), radial-gradient(ellipse at 50% 120%, rgba(0,0,0,0.55), transparent 60%)" }}>
      <div className="ml-[6vw] flex flex-col items-start">
        <div className="mb-3 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.5em] text-amber-300">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" /> Compound 7 · Under siege
        </div>
        <h1 className="text-[min(10vw,15vh,8.5rem)] font-bold leading-[0.85] tracking-[0.06em] text-white drop-shadow-[0_6px_30px_rgba(0,0,0,0.8)]">
          IRON
          <br />
          <span className="text-amber-400">DUST</span>
        </h1>
        <div className="mt-4 w-72">
          <HazardStripe />
        </div>
        <nav className="mt-[3vh] flex flex-col">
          {items.map((it, i) => (
            <button
              key={it.id}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onClick={() => onItem(it.id)}
              className="menu-item group relative flex items-center gap-4 py-[0.5vh] pr-10 text-left"
            >
              <span className="w-6 font-mono text-xs text-white/30 transition-colors group-hover:text-amber-300">{String(i + 1).padStart(2, "0")}</span>
              <span className="relative text-[min(2rem,4.4vh)] font-bold uppercase leading-none tracking-[0.22em] text-white/80 transition-all duration-200 group-hover:translate-x-2 group-hover:text-amber-300">{it.label}</span>
              <span className="absolute -left-4 top-1/2 h-0 w-[3px] -translate-y-1/2 bg-amber-400 transition-all duration-200 group-hover:h-7" />
            </button>
          ))}
        </nav>
        <div className="mt-5 h-6 text-sm font-medium uppercase tracking-[0.25em] text-white/45">{items[hover].sub}</div>
        {best > 0 && (
          <div className="mt-6 border-l-2 border-amber-400 pl-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.35em] text-white/50">Personal best</div>
            <div className="text-3xl font-bold tabular-nums text-amber-300">{best.toLocaleString()}</div>
          </div>
        )}
      </div>
      <div className="absolute bottom-5 left-[6vw] text-xs uppercase tracking-[0.35em] text-white/35">Operator · <span className="text-amber-300/80">{name}</span></div>
      <div className="absolute bottom-5 right-7 text-xs uppercase tracking-[0.35em] text-white/30">v2.0 · WebRTC peer-to-peer · no servers</div>
    </div>
  );
}

export function PauseMenu({ onResume, onSettings, onGraphics, onControls, onQuit, mode, isHost, onEnd }: { onResume: () => void; onSettings: () => void; onGraphics: () => void; onControls: () => void; onQuit: () => void; mode: GameMode; isHost: boolean; onEnd: () => void }) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/65 font-display text-white backdrop-blur-[3px]">
      <div className="relative w-[420px] border border-white/15 bg-[#0e100c]/95 p-10 shadow-2xl">
        <HazardStripe className="absolute left-0 top-0" />
        <h2 className="mb-1 mt-2 text-5xl font-bold uppercase tracking-[0.25em]">Paused</h2>
        <p className="mb-7 text-sm uppercase tracking-[0.3em] text-white/50">{mode === "solo" ? "Click resume to re-engage" : "The match keeps running"}</p>
        <div className="flex flex-col gap-3">
          <Btn primary onClick={onResume}>
            Resume
          </Btn>
          <Btn onClick={onControls}>Controls</Btn>
          <Btn onClick={onSettings}>Settings</Btn>
          <Btn onClick={onGraphics}>Graphics</Btn>
          {mode !== "solo" && isHost && <Btn onClick={onEnd}>End match</Btn>}
          <Btn onClick={onQuit}>{mode === "solo" ? "Abort mission" : "Leave match"}</Btn>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div className="flex flex-col border-l-2 border-white/15 pl-3">
      <span className="text-[11px] font-semibold uppercase tracking-[0.3em] text-white/50">{label}</span>
      <span className={`text-4xl font-bold tabular-nums ${accent ? "text-amber-300" : "text-white"}`}>{value}</span>
    </div>
  );
}

export function GameOver({ s, onRestart, onMenu }: { s: Snapshot; onRestart: () => void; onMenu: () => void }) {
  const mm = Math.floor(s.survived / 60),
    ss = String(s.survived % 60).padStart(2, "0");
  return (
    <div className="fade-in absolute inset-0 z-20 flex items-center justify-center bg-gradient-to-b from-red-950/70 to-black/90 font-display text-white">
      <div className="relative w-[720px] max-w-[94vw] border border-white/15 bg-black/70 p-10 backdrop-blur">
        <HazardStripe className="absolute left-0 top-0" />
        <div className="mt-2 text-xs font-semibold uppercase tracking-[0.5em] text-red-400">Mission failed</div>
        <h2 className="mb-1 text-6xl font-bold uppercase tracking-[0.15em]">You were overrun</h2>
        {s.newBest && <div className="mb-2 inline-block bg-amber-400 px-3 py-1 text-sm font-bold uppercase tracking-[0.3em] text-black">★ New personal best</div>}
        <div className="mb-8 mt-6 grid grid-cols-3 gap-x-8 gap-y-6">
          <Stat label="Score" value={s.score.toLocaleString()} accent />
          <Stat label="Wave reached" value={s.wave} />
          <Stat label="Time survived" value={`${mm}:${ss}`} />
          <Stat label="Hostiles down" value={s.kills} />
          <Stat label="Headshots" value={s.headshots} />
          <Stat label="Accuracy" value={`${s.accuracy}%`} />
        </div>
        <div className="mb-8 text-sm uppercase tracking-[0.25em] text-white/50">Best: {s.best.toLocaleString()}</div>
        <div className="flex gap-4">
          <Btn primary onClick={onRestart}>
            ↻ Redeploy
          </Btn>
          <Btn onClick={onMenu}>Main menu</Btn>
        </div>
      </div>
    </div>
  );
}

export function Shop({ s, items, onBuy, onClose, onDeploy }: { s: Snapshot; items: ShopItem[]; onBuy: (id: string) => void; onClose: () => void; onDeploy: () => void }) {
  const groups: Record<string, ShopItem[]> = {};
  for (const it of items) (groups[it.group] ||= []).push(it);
  const [tab, setTab] = useState("SUPPLIES");
  const names = Object.keys(groups);
  const cur = names.includes(tab) ? tab : names[0];
  return (
    <div className="fade-in absolute inset-0 z-20 flex items-center justify-center bg-black/80 font-display text-white backdrop-blur-sm">
      <div className="relative flex h-[min(90vh,720px)] w-[min(94vw,980px)] flex-col border border-white/15 bg-[#0d0f0b]/95 p-6 shadow-2xl sm:p-8">
        <HazardStripe className="absolute left-0 top-0" />
        <div className="mt-1 flex items-end justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.5em] text-emerald-300">Wave {s.wave} cleared</div>
            <h2 className="text-5xl font-bold uppercase tracking-[0.2em]">Armory</h2>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-[0.35em] text-white/50">Credits</div>
            <div className="text-5xl font-bold tabular-nums text-amber-300">◆ {s.credits.toLocaleString()}</div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap gap-1.5 border-b border-white/10 pb-3">
          {names.map((n) => (
            <button key={n} onClick={() => setTab(n)} className={`border px-3 py-1.5 text-xs font-bold uppercase tracking-widest transition-colors ${cur === n ? "border-amber-400 bg-amber-400 text-black" : "border-white/15 text-white/60 hover:border-amber-400/50 hover:text-white"}`}>
              {n}
            </button>
          ))}
        </div>
        <div className="mt-4 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
          {(groups[cur] ?? []).map((it) => (
            <button
              key={it.id}
              onClick={() => onBuy(it.id)}
              disabled={!it.canBuy}
              className={`group flex items-center justify-between gap-4 border p-4 text-left transition-all ${
                it.canBuy ? "border-white/20 bg-white/[0.04] hover:border-amber-400 hover:bg-amber-400/10" : "cursor-not-allowed border-white/10 bg-white/[0.02] opacity-60"
              }`}
            >
              <div className="min-w-0">
                <div className="text-lg font-bold uppercase tracking-wider">{it.name}</div>
                <div className="text-sm text-white/60">{it.desc}</div>
                {it.max > 1 && (
                  <div className="mt-2 flex gap-1">
                    {Array.from({ length: it.max }).map((_, i) => (
                      <span key={i} className={`h-1.5 w-7 ${i < it.level ? "bg-amber-400" : "bg-white/15"}`} />
                    ))}
                  </div>
                )}
              </div>
              <div className="shrink-0 text-right">
                {it.level >= it.max ? (
                  <span className="text-sm font-bold uppercase tracking-widest text-emerald-300">{it.group === "SUPPLIES" ? "Full" : it.max === 1 ? "Owned" : "Max"}</span>
                ) : (
                  <span className={`text-2xl font-bold tabular-nums ${it.canBuy ? "text-amber-300" : "text-red-400/80"}`}>◆ {it.cost}</span>
                )}
              </div>
            </button>
          ))}
        </div>
        <div className="mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <div className="text-sm uppercase tracking-[0.25em] text-white/50">
            HP {s.hp} · Armor {s.armor} · Frags {s.grenades}
          </div>
          <div className="flex gap-3">
            <Btn small onClick={onClose}>Back to field [B]</Btn>
            <Btn small primary onClick={onDeploy}>
              Deploy now ▶
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

export type { GameStatus };
export { Stat };
