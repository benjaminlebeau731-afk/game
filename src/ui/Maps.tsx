import { useEffect, useRef } from "react";
import type { Game } from "../game/Game";
import { MAPS, MAP_ORDER, type MapDef, type MapId } from "../game/maps";
import { Btn, HazardStripe } from "./Menus";

/** top-down preview rendered from the real collision layout of the map */
function Preview({ game, map, delay }: { game: Game | null; map: MapDef; delay: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !game) return;
    const id = window.setTimeout(() => {
      const L = game.mapLayout(map.id);
      const W = c.width,
        H = c.height;
      const x = c.getContext("2d")!;
      const sky = Math.round(H * 0.3);
      const g = x.createLinearGradient(0, 0, 0, sky);
      g.addColorStop(0, map.palette[0]);
      g.addColorStop(1, map.palette[1]);
      x.fillStyle = g;
      x.fillRect(0, 0, W, sky);
      // sun / moon
      x.fillStyle = map.id === "harbor" ? "#e8efff" : "rgba(255,244,214,0.95)";
      x.beginPath();
      x.arc(W * 0.8, sky * 0.45, map.id === "harbor" ? 9 : 14, 0, 7);
      x.fill();
      if (map.id === "harbor") {
        x.fillStyle = "rgba(255,255,255,0.8)";
        for (let i = 0; i < 40; i++) x.fillRect((i * 97) % W, (i * 41) % sky, 1.4, 1.4);
      }
      // ground
      const night = map.id === "harbor";
      x.fillStyle = night ? "#10151f" : map.id === "arctic" ? "#dfe8f1" : map.id === "estate" ? "#5b8a45" : map.id === "urban" ? "#3d3f44" : map.id === "foundry" ? "#4a4741" : "#c9a876";
      x.fillRect(0, sky, W, H - sky);
      const s = (H - sky - 12) / (L.half * 2);
      const ox = W / 2,
        oy = sky + (H - sky) / 2;
      x.save();
      x.translate(ox, oy);
      for (const r of L.rects) {
        const h = r[4];
        const tall = Math.min(1, h / 9);
        x.fillStyle = night ? `rgb(${60 + tall * 60},${70 + tall * 60},${95 + tall * 70})` : map.id === "arctic" ? `rgb(${150 + tall * 60},${165 + tall * 60},${185 + tall * 50})` : `rgb(${110 + tall * 90},${100 + tall * 70},${85 + tall * 50})`;
        x.fillRect(r[0] * s, r[1] * s, Math.max(1, r[2] * s), Math.max(1, r[3] * s));
      }
      x.strokeStyle = map.palette[2];
      x.globalAlpha = 0.6;
      x.lineWidth = 1.5;
      x.strokeRect(-L.half * s, -L.half * s, L.half * 2 * s, L.half * 2 * s);
      x.globalAlpha = 1;
      // spawn markers
      x.fillStyle = "#59ff8a";
      x.beginPath();
      x.arc(L.spawns[0][0] * s, L.spawns[0][1] * s, 3.4, 0, 7);
      x.fill();
      x.fillStyle = "rgba(255,80,60,0.9)";
      for (const sp of L.spawns.slice(1)) {
        x.beginPath();
        x.arc(sp[0] * s, sp[1] * s, 1.8, 0, 7);
        x.fill();
      }
      x.restore();
    }, delay);
    return () => window.clearTimeout(id);
  }, [game, map, delay]);
  return <canvas ref={ref} width={340} height={230} className="block w-full" />;
}

export function MapCard({ game, map, selected, onPick, delay, disabled }: { game: Game | null; map: MapDef; selected: boolean; onPick: () => void; delay: number; disabled?: boolean }) {
  return (
    <button
      onClick={onPick}
      disabled={disabled}
      className={`group relative overflow-hidden border text-left transition-all disabled:cursor-default ${selected ? "border-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.35)]" : "border-white/15 enabled:hover:border-white/50"} bg-black/50`}
    >
      <Preview game={game} map={map} delay={delay} />
      <div className="absolute left-2 top-2 border border-white/20 bg-black/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.25em] text-white/80">{map.tag}</div>
      {selected && <div className="absolute right-2 top-2 bg-amber-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.25em] text-black">Selected</div>}
      <div className="p-3">
        <div className="flex items-baseline justify-between">
          <div className="font-display text-2xl font-bold uppercase tracking-[0.12em]" style={{ color: selected ? "#fbbf24" : "white" }}>
            {map.name}
          </div>
          <div className="font-mono text-xs text-white/45">{map.size}</div>
        </div>
        <p className="mt-1 min-h-[3.6rem] text-[13px] leading-snug text-white/60">{map.desc}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {map.features.map((f) => (
            <span key={f} className="border border-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-white/60">
              {f}
            </span>
          ))}
        </div>
      </div>
    </button>
  );
}

/** full-screen map selection (solo + multiplayer host) */
export function MapSelect({ game, selected, onSelect, onDeploy, onBack, deployLabel = "Deploy" }: { game: Game | null; selected: MapId; onSelect: (id: MapId) => void; onDeploy: () => void; onBack: () => void; deployLabel?: string }) {
  return (
    <div className="absolute inset-0 z-30 flex overflow-y-auto bg-black/80 p-6 backdrop-blur-sm">
      <div className="relative m-auto w-[1240px] max-w-full border border-white/15 bg-[#0e100c]/95 p-8 shadow-2xl">
        <HazardStripe className="absolute left-0 top-0" />
        <div className="mb-6 mt-2 flex items-end justify-between">
          <h2 className="font-display text-4xl font-bold uppercase tracking-[0.25em] text-white">Select map</h2>
          <div className="text-sm uppercase tracking-[0.3em] text-white/45">
            {MAPS[selected].name} · {MAPS[selected].tag}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {MAP_ORDER.map((id, i) => (
            <MapCard key={id} game={game} map={MAPS[id]} selected={selected === id} onPick={() => onSelect(id)} delay={60 + i * 90} />
          ))}
        </div>
        <div className="mt-6 flex items-center gap-4">
          <Btn onClick={onBack}>← Back</Btn>
          <button onClick={onDeploy} className="border border-amber-400 bg-amber-400 px-8 py-3 font-display text-xl font-bold uppercase tracking-[0.3em] text-black transition-all hover:bg-amber-300">
            {deployLabel}
          </button>
          <div className="ml-auto text-xs uppercase tracking-[0.25em] text-white/35">Green dot = player start · red = enemy spawn lanes</div>
        </div>
      </div>
    </div>
  );
}

/** compact lobby picker: host chooses, everyone sees */
export function MapChips({ selected, host, onSelect }: { selected: string; host: boolean; onSelect: (id: MapId) => void }) {
  return (
    <div className="menu-in pointer-events-auto absolute left-1/2 top-[104px] flex -translate-x-1/2 gap-2">
      {MAP_ORDER.map((id) => {
        const m = MAPS[id];
        const on = selected === id;
        return (
          <button
            key={id}
            disabled={!host}
            onClick={() => onSelect(id)}
            title={m.desc}
            className={`relative w-[128px] overflow-hidden border px-2 pb-1.5 pt-6 text-left backdrop-blur-md transition-all disabled:cursor-default ${on ? "border-amber-400 bg-amber-400/20" : "border-white/15 bg-black/55 enabled:hover:border-amber-400/60"}`}
          >
            <div className="absolute inset-x-0 top-0 h-4" style={{ background: `linear-gradient(90deg, ${m.palette[0]}, ${m.palette[1]}, ${m.palette[2]})` }} />
            <div className="text-[13px] font-bold uppercase leading-tight tracking-wider">{m.name}</div>
            <div className="text-[9px] uppercase tracking-widest text-white/50">{m.tag}</div>
          </button>
        );
      })}
    </div>
  );
}
