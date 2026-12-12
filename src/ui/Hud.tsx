import { useEffect, useRef } from "react";
import type { Settings, Snapshot } from "../game/types";

const slotKeys = ["1", "2", "3", "4", "5"];

function Radar({ s, walls }: { s: Snapshot; walls: number[][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const size = c.width;
    const R = size / 2;
    const range = 52;
    const sc = R / range;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(R, R, R - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(10,14,10,0.62)";
    ctx.fillRect(0, 0, size, size);
    // world geometry
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(s.yaw);
    ctx.scale(sc, sc);
    ctx.translate(-s.px, -s.pz);
    ctx.fillStyle = "rgba(190,170,120,0.28)";
    ctx.strokeStyle = "rgba(230,200,130,0.45)";
    ctx.lineWidth = 0.35;
    for (const w of walls) {
      if (Math.abs(w[0] + w[2] / 2 - s.px) > range + 15 || Math.abs(w[1] + w[3] / 2 - s.pz) > range + 15) continue;
      ctx.fillRect(w[0], w[1], w[2], w[3]);
      ctx.strokeRect(w[0], w[1], w[2], w[3]);
    }
    ctx.restore();
    // grid rings
    ctx.strokeStyle = "rgba(120,255,140,0.14)";
    ctx.lineWidth = 1;
    for (const f of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(R, R, R * f - 1, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(R, 0);
    ctx.lineTo(R, size);
    ctx.moveTo(0, R);
    ctx.lineTo(size, R);
    ctx.stroke();
    // blips
    const cos = Math.cos(s.yaw),
      sin = Math.sin(s.yaw);
    const place = (x: number, z: number) => [R + (x * cos - z * sin) * sc, R + (x * sin + z * cos) * sc] as const;
    for (const k of s.pickups) {
      const [bx, by] = place(k.x, k.z);
      ctx.fillStyle = k.type === "health" ? "#4ade80" : k.type === "armor" ? "#60a5fa" : k.type === "ammo" ? "#fbbf24" : "#f87171";
      ctx.fillRect(bx - 2.5, by - 2.5, 5, 5);
    }
    for (const a of s.allies) {
      let [bx, by] = place(a.x, a.z);
      const d = Math.hypot(bx - R, by - R);
      if (d > R - 6) {
        bx = R + ((bx - R) / d) * (R - 6);
        by = R + ((by - R) / d) * (R - 6);
      }
      ctx.fillStyle = "#60a5fa";
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#dbeafe";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 180);
    for (const e of s.radar) {
      let [bx, by] = place(e.x, e.z);
      const d = Math.hypot(bx - R, by - R);
      const edge = d > R - 6;
      if (edge) {
        bx = R + ((bx - R) / d) * (R - 6);
        by = R + ((by - R) / d) * (R - 6);
      }
      const r = e.type === "boss" ? 6 : e.type === "heavy" ? 4.5 : 3.5;
      ctx.fillStyle = e.alert ? `rgba(255,70,50,${edge ? 0.6 : pulse})` : "rgba(255,150,60,0.6)";
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      if (e.type === "boss") {
        ctx.strokeStyle = "#ffd0a0";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
    // player arrow
    ctx.fillStyle = "#f5e6b0";
    ctx.beginPath();
    ctx.moveTo(R, R - 7);
    ctx.lineTo(R + 5, R + 6);
    ctx.lineTo(R, R + 3);
    ctx.lineTo(R - 5, R + 6);
    ctx.closePath();
    ctx.fill();
    // fov cone
    ctx.fillStyle = "rgba(245,230,176,0.08)";
    ctx.beginPath();
    ctx.moveTo(R, R);
    ctx.arc(R, R, R - 2, -Math.PI / 2 - 0.65, -Math.PI / 2 + 0.65);
    ctx.closePath();
    ctx.fill();
  });
  return (
    <div className="relative h-[168px] w-[168px] rounded-full border-2 border-amber-400/40 shadow-[0_0_30px_rgba(0,0,0,0.6)]">
      <canvas ref={ref} width={168} height={168} className="h-full w-full rounded-full" />
      <span className="absolute left-1/2 top-0.5 -translate-x-1/2 font-mono text-[10px] font-bold text-amber-300">N</span>
    </div>
  );
}

function Compass({ yaw }: { yaw: number }) {
  const heading = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
  const marks: { a: number; label?: string; major: boolean }[] = [];
  for (let a = 0; a < 360; a += 15) {
    const label = a === 0 ? "N" : a === 90 ? "E" : a === 180 ? "S" : a === 270 ? "W" : a % 45 === 0 ? ({ 45: "NE", 135: "SE", 225: "SW", 315: "NW" } as Record<number, string>)[a] : undefined;
    marks.push({ a, label, major: a % 45 === 0 });
  }
  const ppd = 3.2;
  return (
    <div className="relative h-8 w-[380px] overflow-hidden" style={{ maskImage: "linear-gradient(90deg, transparent, #000 25%, #000 75%, transparent)" }}>
      {marks.map((m) => {
        let d = m.a - heading;
        d = ((d + 540) % 360) - 180;
        return (
          <div key={m.a} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `calc(50% + ${d * ppd}px)` }}>
            <span className={`font-mono text-[11px] font-bold leading-none ${m.label ? "text-amber-300" : "text-transparent"}`}>{m.label ?? "."}</span>
            <span className={`mt-0.5 w-px ${m.major ? "h-3 bg-amber-200" : "h-2 bg-amber-200/50"}`} />
          </div>
        );
      })}
      <div className="absolute bottom-0 left-1/2 h-0 w-0 -translate-x-1/2 border-x-[5px] border-b-[7px] border-x-transparent border-b-white" />
    </div>
  );
}

function Crosshair({ s, style }: { s: Snapshot; style: Settings["crosshair"] }) {
  // the normal crosshair is hidden for the whole time the player aims down sights / is scoped
  if (s.zoomed || s.scoped) return null;
  const gap = s.spread * (1 - s.ads * 0.2);
  const op = 1 - s.ads * 0.35;
  if (style === "dot")
    return <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_#000]" style={{ opacity: op }} />;
  if (style === "circle")
    return (
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/90 shadow-[0_0_4px_#000]" style={{ width: gap * 2 + 8, height: gap * 2 + 8, opacity: op }}>
        <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
      </div>
    );
  const bar = "absolute bg-white shadow-[0_0_3px_#000]";
  return (
    <div className="absolute left-1/2 top-1/2" style={{ opacity: op }}>
      <div className={bar} style={{ width: 2, height: 9, left: -1, top: -gap - 9 }} />
      <div className={bar} style={{ width: 2, height: 9, left: -1, top: gap }} />
      <div className={bar} style={{ width: 9, height: 2, top: -1, left: -gap - 9 }} />
      <div className={bar} style={{ width: 9, height: 2, top: -1, left: gap }} />
      <div className="absolute h-[2px] w-[2px] -translate-x-1/2 -translate-y-1/2 bg-amber-300" />
    </div>
  );
}

function Bar({ value, color, label, icon }: { value: number; color: string; label: string; icon: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-5 text-center text-sm opacity-80">{icon}</span>
      <div className="relative h-3.5 w-56 overflow-hidden rounded-sm border border-white/15 bg-black/55 skew-x-[-14deg]">
        <div className="h-full transition-[width] duration-150" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
        <div className="absolute inset-0 bg-gradient-to-b from-white/25 to-transparent" />
      </div>
      <span className="w-10 font-display text-xl font-bold leading-none tabular-nums text-white">{value}</span>
      <span className="sr-only">{label}</span>
    </div>
  );
}

function DuelBar({ s }: { s: Snapshot }) {
  const m = s.match;
  if (!m) return null;
  const me = m.rows.find((r) => r.id === s.selfId);
  const opp = m.rows.find((r) => r.id !== s.selfId);
  const t = Math.ceil(m.timeLeft);
  return (
    <div className="flex items-center gap-5 rounded-sm border border-white/10 bg-black/50 px-5 py-1.5 backdrop-blur-sm">
      <div className="flex flex-col items-end leading-none">
        <span className="max-w-[120px] truncate text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-300">{me?.name ?? "You"}</span>
        <span className="text-4xl font-bold tabular-nums">{me?.kills ?? 0}</span>
      </div>
      <div className="flex flex-col items-center leading-none">
        <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/50">First to {m.scoreLimit}</span>
        <span className="font-mono text-xl font-bold text-amber-300">
          {Math.floor(t / 60)}:{String(t % 60).padStart(2, "0")}
        </span>
      </div>
      <div className="flex flex-col items-start leading-none">
        <span className="max-w-[120px] truncate text-[10px] font-semibold uppercase tracking-[0.3em] text-red-300">{opp?.name ?? "Opponent"}</span>
        <span className="text-4xl font-bold tabular-nums">{opp?.kills ?? 0}</span>
      </div>
    </div>
  );
}

function MpOverlay({ s }: { s: Snapshot }) {
  const m = s.match;
  if (s.mode === "solo" || !m) return null;
  return (
    <>
      {m.phase === "countdown" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="text-[9rem] font-bold leading-none text-amber-300 drop-shadow-[0_6px_30px_rgba(0,0,0,0.9)]">{Math.max(1, Math.ceil(m.countdown))}</div>
          <div className="text-2xl font-semibold uppercase tracking-[0.4em] text-white/80">{m.mode === "duel" ? "Duel begins" : "Wave 1 incoming"}</div>
        </div>
      )}
      {m.mode === "coop" && (
        <div className="absolute left-5 top-[236px] flex w-48 flex-col gap-1">
          {m.rows.map((r) => (
            <div key={r.id} className={`flex items-center justify-between rounded-sm border-l-4 bg-black/45 px-2 py-1 text-sm font-semibold ${r.dead ? "border-red-500 text-red-300/80" : "border-sky-400 text-white"}`}>
              <span className="max-w-[100px] truncate uppercase tracking-wider">{r.name}</span>
              <span className="tabular-nums text-white/70">{r.dead ? "DOWN" : r.kills}</span>
            </div>
          ))}
        </div>
      )}
      {s.spectating && s.status === "dead" && <div className="absolute bottom-[22%] left-1/2 -translate-x-1/2 text-lg font-bold uppercase tracking-[0.3em] text-red-300">Down · respawn next wave</div>}
      {!s.locked && s.status === "playing" && m.phase !== "results" && (
        <div className="absolute left-1/2 top-[62%] -translate-x-1/2 rounded-sm border border-amber-400/60 bg-black/65 px-6 py-3 text-xl font-bold uppercase tracking-[0.3em] text-amber-300">Click to engage</div>
      )}
    </>
  );
}

export default function Hud({ s, settings, walls }: { s: Snapshot; settings: Settings; walls: number[][] }) {
  const reloading = s.reloading >= 0;
  const lowAmmo = s.ammo <= Math.ceil(s.mag * 0.25);
  const vign = Math.min(0.85, s.dmgFlash * 0.7 + (s.lowHp ? 0.25 + 0.15 * Math.sin(performance.now() / 260) : 0));
  return (
    <div className="pointer-events-none absolute inset-0 select-none overflow-hidden font-display text-white">
      {/* damage vignette */}
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at center, transparent 45%, rgba(190,10,10,${vign}) 100%)` }} />
      {s.lowHp && <div className="absolute inset-0 bg-black/10 backdrop-grayscale-[0.3]" />}

      {/* scope */}
      {s.scoped && <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0, transparent 33vh, #000 33.4vh)" }} />}
      {s.scoped && (
        <>
          <div className="absolute left-0 right-0 top-1/2 h-px bg-black/90" />
          <div className="absolute bottom-0 left-1/2 top-0 w-px bg-black/90" />
          <div className="absolute left-1/2 top-1/2 h-[66vh] w-[66vh] -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[inset_0_0_80px_rgba(0,0,0,0.85)]" />
          <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="absolute left-1/2 h-px w-3 -translate-x-1/2 bg-black/80" style={{ top: `calc(50% + ${i * 3.2}vh)` }} />
          ))}
        </>
      )}

      <Crosshair s={s} style={settings.crosshair} />

      {/* hit marker */}
      {s.hitId > 0 && (
        <div key={s.hitId} className={`hit-marker ${s.hitKind === 2 ? "hit-kill" : s.hitKind === 1 ? "hit-head" : ""}`}>
          <i />
          <i />
          <i />
          <i />
        </div>
      )}

      {/* damage direction */}
      {s.indicators.map((d) => (
        <div key={d.id} className="absolute left-1/2 top-1/2 h-0 w-0" style={{ transform: `rotate(${d.ang}rad)`, opacity: Math.max(0, 1 - d.t / 2200) }}>
          <div className="absolute -left-14 -top-[170px] h-10 w-28 rounded-[50%] border-t-[6px] border-red-500 shadow-[0_-8px_18px_rgba(255,40,30,0.7)]" />
        </div>
      ))}

      {/* top-left radar */}
      <div className="absolute left-5 top-5 flex flex-col gap-2">
        <Radar s={s} walls={walls} />
        <div className="flex items-center gap-3 pl-1 text-[11px] font-semibold uppercase tracking-widest text-white/70">
          <span className="text-amber-300">●</span> HOSTILE
          <span className="text-emerald-300">■</span> SUPPLY
        </div>
      </div>

      {/* top center: wave + compass */}
      <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-col items-center gap-1">
        {s.mode === "duel" && <DuelBar s={s} />}
        <div className={`items-center gap-4 rounded-sm border border-white/10 bg-black/45 px-5 py-1.5 backdrop-blur-sm ${s.mode === "duel" ? "hidden" : "flex"}`}>
          <div className="flex flex-col items-center leading-none">
            <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-amber-300/90">Wave</span>
            <span className="text-3xl font-bold tabular-nums">{s.wave}</span>
          </div>
          <div className="h-8 w-px bg-white/15" />
          <div className="flex flex-col items-center leading-none">
            <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/60">{s.waveState === "intermission" ? "Next wave" : "Hostiles"}</span>
            <span className={`text-3xl font-bold tabular-nums ${s.waveState === "intermission" ? "text-emerald-300" : s.enemiesLeft <= 3 && s.enemiesLeft > 0 ? "text-amber-300" : ""}`}>
              {s.waveState === "intermission" ? Math.ceil(s.intermission) : s.enemiesLeft}
            </span>
          </div>
        </div>
        <Compass yaw={s.yaw} />
      </div>

      {/* top right: score + feed */}
      <div className="absolute right-5 top-5 flex w-72 flex-col items-end gap-1">
        <div className="text-[11px] font-semibold uppercase tracking-[0.3em] text-white/60">Score</div>
        <div className="text-5xl font-bold leading-none tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">{s.score.toLocaleString()}</div>
        <div className="flex items-center gap-3 text-sm font-semibold text-white/80">
          <span className="rounded-sm bg-black/40 px-2 py-0.5 text-amber-300">◆ {s.credits.toLocaleString()} CR</span>
          <span>{s.kills} KILLS</span>
          <span>{s.headshots} HS</span>
        </div>
        <div className="mt-3 flex w-full flex-col items-end gap-1">
          {s.feed.map((f) => (
            <div
              key={f.id}
              className={`feed-in rounded-sm border-r-4 bg-black/50 px-3 py-1 text-sm font-semibold tracking-wide ${
                f.kind === "head" ? "border-red-500 text-red-300" : f.kind === "kill" ? "border-amber-400 text-white" : f.kind === "warn" ? "border-red-600 text-red-400" : "border-emerald-400 text-emerald-300"
              }`}
            >
              {f.text}
            </div>
          ))}
        </div>
      </div>

      {/* combo */}
      {s.combo > 1 && (
        <div className="absolute right-5 top-[210px] flex w-60 flex-col items-end">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold uppercase tracking-widest text-white/60">Streak {s.combo}</span>
            <span className={`text-4xl font-bold italic ${s.mult >= 4 ? "text-red-400" : s.mult >= 2 ? "text-amber-300" : "text-white"}`}>x{s.mult}</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded bg-white/10">
            <div className="h-full bg-amber-400" style={{ width: `${(s.comboT / 4.5) * 100}%` }} />
          </div>
        </div>
      )}

      {/* bottom left: health */}
      <div className="absolute bottom-6 left-6 flex flex-col gap-1.5">
        <Bar value={s.hp} color={s.hp < 30 ? "linear-gradient(90deg,#b91c1c,#ef4444)" : "linear-gradient(90deg,#15803d,#4ade80)"} label="Health" icon="✚" />
        <Bar value={s.armor} color="linear-gradient(90deg,#1d4ed8,#60a5fa)" label="Armor" icon="⛨" />
        {s.sprinting && <div className="pl-7 text-[11px] font-semibold uppercase tracking-[0.3em] text-white/50">Sprinting</div>}
      </div>

      {/* bottom right: weapon */}
      <div className="absolute bottom-6 right-6 flex flex-col items-end gap-2">
        <div className="flex gap-1.5">
          {s.weapons.map((w, i) => (
            <div key={w.id} className={`flex h-9 min-w-14 items-center justify-center gap-1 rounded-sm border px-2 text-xs font-bold uppercase tracking-wider ${i === s.weaponIdx ? "border-amber-400 bg-amber-400/20 text-amber-200" : "border-white/10 bg-black/40 text-white/50"}`}>
              <span className="text-[10px] opacity-70">{slotKeys[i]}</span>
              {w.id}
            </div>
          ))}
        </div>
        <div className="text-sm font-semibold uppercase tracking-[0.25em] text-white/70">
          {s.weaponName} <span className="text-white/40">· {s.caliber}</span>
        </div>
        <div className="flex items-end gap-3">
          <span className={`text-7xl font-bold leading-none tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] ${s.ammo === 0 ? "text-red-500" : lowAmmo ? "text-amber-300" : "text-white"}`}>{s.ammo}</span>
          <span className="pb-1.5 text-3xl font-semibold text-white/50 tabular-nums">/ {s.reserve}</span>
        </div>
        <div className="flex items-center gap-3 text-sm font-semibold text-white/80">
          <div className="flex items-center gap-1">
            {Array.from({ length: Math.max(s.grenades, 0) }).map((_, i) => (
              <span key={i} className="inline-block h-4 w-2.5 rounded-sm bg-gradient-to-b from-lime-600 to-lime-900 ring-1 ring-black/60" />
            ))}
            <span className="ml-1 text-[11px] tracking-widest text-white/50">[G] FRAG</span>
          </div>
        </div>
      </div>

      {/* reload bar */}
      {reloading && (
        <div className="absolute left-1/2 top-[56%] w-44 -translate-x-1/2">
          <div className="mb-1 text-center text-xs font-bold uppercase tracking-[0.35em] text-amber-200">Reloading</div>
          <div className="h-1.5 overflow-hidden rounded bg-white/15">
            <div className="h-full bg-amber-400" style={{ width: `${s.reloading * 100}%` }} />
          </div>
        </div>
      )}
      {!reloading && s.ammo === 0 && s.reserve === 0 && <div className="absolute left-1/2 top-[56%] -translate-x-1/2 text-xl font-bold uppercase tracking-[0.3em] text-red-500">No ammo</div>}
      {!reloading && s.ammo > 0 && lowAmmo && s.reserve > 0 && <div className="absolute left-1/2 top-[56%] -translate-x-1/2 text-sm font-bold uppercase tracking-[0.3em] text-amber-300">Reload [R]</div>}

      {/* banner */}
      {s.banner && (
        <div key={s.bannerId} className="banner absolute left-1/2 top-[18%] flex -translate-x-1/2 flex-col items-center text-center">
          <div className="text-6xl font-bold uppercase tracking-[0.2em] drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">{s.banner}</div>
          <div className="mt-1 h-px w-72 bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
          <div className="mt-2 text-base font-semibold uppercase tracking-[0.3em] text-amber-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{s.bannerSub}</div>
        </div>
      )}

      {/* medal */}
      {s.medal && (
        <div key={s.medal.id} className="medal absolute left-1/2 top-[66%] flex -translate-x-1/2 flex-col items-center">
          <div className="text-3xl font-bold uppercase italic tracking-[0.15em] text-amber-300 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">{s.medal.text}</div>
          {s.medal.bonus > 0 && <div className="text-sm font-semibold text-white/80">+{s.medal.bonus}</div>}
        </div>
      )}

      {/* prompt */}
      {s.prompt && (
        <div className="absolute bottom-[14%] left-1/2 -translate-x-1/2 rounded-sm border border-emerald-400/40 bg-black/55 px-5 py-2 text-base font-bold uppercase tracking-[0.25em] text-emerald-300 backdrop-blur-sm">{s.prompt}</div>
      )}

      <MpOverlay s={s} />

      {settings.showFps && <div className="absolute bottom-2 left-1/2 -translate-x-1/2 font-mono text-xs text-lime-300">{s.fps} FPS</div>}
    </div>
  );
}
