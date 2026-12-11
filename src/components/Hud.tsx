import type { HudState } from "../game/Game";

const AMBER = "#f2b632";

function Bar({ value, color, label, icon }: { value: number; color: string; label: string; icon: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-7 text-center text-lg opacity-90" style={{ color }}>
        {icon}
      </div>
      <div className="relative h-[10px] w-56 overflow-hidden bg-black/55 ring-1 ring-white/20 [clip-path:polygon(0_0,100%_0,calc(100%-8px)_100%,0_100%)]">
        <div className="absolute inset-y-0 left-0 transition-[width] duration-150" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
        <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "repeating-linear-gradient(90deg, transparent 0 18px, rgba(0,0,0,.9) 18px 20px)" }} />
      </div>
      <div className="mono w-12 text-2xl font-bold leading-none tracking-tight text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]">{value}</div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

function Radar({ s }: { s: HudState }) {
  const size = 150;
  const r = size / 2;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <div className="absolute inset-0 rounded-full border border-emerald-400/40 bg-emerald-950/35 shadow-[0_0_20px_rgba(16,185,129,0.15)] backdrop-blur-[2px]" />
      <div className="absolute inset-[25%] rounded-full border border-emerald-400/20" />
      <div className="absolute inset-[50%] rounded-full border border-emerald-400/20" />
      <div className="absolute left-1/2 top-0 h-full w-px bg-emerald-400/15" />
      <div className="absolute left-0 top-1/2 h-px w-full bg-emerald-400/15" />
      <div className="radar-sweep absolute inset-0 rounded-full" style={{ background: "conic-gradient(from 0deg, rgba(52,211,153,0.28), rgba(52,211,153,0) 60deg)" }} />
      {/* north marker */}
      <div
        className="mono absolute text-[10px] font-bold text-red-400"
        style={{ left: r + Math.sin(s.heading) * (r - 9) - 4, top: r - Math.cos(s.heading) * (r - 9) - 7 }}
      >
        N
      </div>
      {/* player */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className="h-0 w-0 border-x-[5px] border-b-[11px] border-x-transparent border-b-amber-300" />
      </div>
      {s.radar.map((b, i) => (
        <div
          key={i}
          className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: r + b.x * (r - 8),
            top: r - b.y * (r - 8),
            background: b.t === 2 ? "#ff7a1a" : b.t === 1 ? "#ffd23a" : "#ff3b30",
            boxShadow: `0 0 6px ${b.t === 2 ? "#ff7a1a" : "#ff3b30"}`,
            width: b.t === 2 ? 10 : 7,
            height: b.t === 2 ? 10 : 7,
          }}
        />
      ))}
    </div>
  );
}

function Crosshair({ s }: { s: HudState }) {
  const pxPerDeg = (typeof window !== "undefined" ? window.innerHeight : 900) / 78;
  const gap = 5 + Math.min(70, s.spread * pxPerDeg);
  const op = Math.max(0, 1 - s.ads * 1.6);
  const len = 9;
  const common = "absolute bg-white shadow-[0_0_2px_rgba(0,0,0,0.9)]";
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2" style={{ opacity: op }}>
      <div className={common} style={{ width: 2, height: len, left: -1, top: -gap - len }} />
      <div className={common} style={{ width: 2, height: len, left: -1, top: gap }} />
      <div className={common} style={{ width: len, height: 2, top: -1, left: -gap - len }} />
      <div className={common} style={{ width: len, height: 2, top: -1, left: gap }} />
      <div className="absolute h-[2px] w-[2px] bg-white/90" style={{ left: -1, top: -1 }} />
    </div>
  );
}

function Scope({ ads }: { ads: number }) {
  const o = Math.max(0, (ads - 0.85) / 0.15);
  return (
    <div className="pointer-events-none absolute inset-0" style={{ opacity: o }}>
      <div className="absolute inset-0" style={{ background: "radial-gradient(circle at center, transparent 0, transparent 36vmin, rgba(0,0,0,0.85) 36.4vmin, #000 37vmin)" }} />
      <div className="absolute left-1/2 top-1/2 h-[72vmin] w-[72vmin] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ boxShadow: "inset 0 0 60px 12px rgba(0,0,0,0.6)" }} />
      <div className="absolute left-0 top-1/2 h-[2px] w-full -translate-y-1/2 bg-black/90" style={{ clipPath: "polygon(0 0, 37vmin 0, 37vmin 100%, 0 100%)" }} />
      <div className="absolute left-1/2 top-1/2 h-[2px] w-[36vmin] -translate-y-1/2 bg-black/90" style={{ marginLeft: "1.5vmin" }} />
      <div className="absolute left-1/2 top-1/2 h-[36vmin] w-[2px] -translate-x-1/2 bg-black/90" style={{ marginTop: "1.5vmin" }} />
      <div className="absolute left-1/2 top-1/2 h-[36vmin] w-[2px] -translate-x-1/2 -translate-y-full bg-black/90" style={{ marginTop: "-1.5vmin" }} />
      <div className="absolute left-1/2 top-1/2 h-[2px] w-[36vmin] -translate-x-full -translate-y-1/2 bg-black/90" style={{ marginLeft: "-1.5vmin" }} />
      {[-24, -18, -12, -6, 6, 12, 18, 24].map((v) => (
        <div key={v}>
          <div className="absolute left-1/2 top-1/2 h-[1.4vmin] w-[2px] -translate-x-1/2 bg-black/90" style={{ marginTop: `${v * 0.6 - 0.7}vmin`, marginLeft: 0 }} />
          <div className="absolute left-1/2 top-1/2 h-[2px] w-[1.4vmin] -translate-y-1/2 bg-black/90" style={{ marginLeft: `${v * 0.6 - 0.7}vmin` }} />
        </div>
      ))}
      <div className="absolute left-1/2 top-1/2 h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600" />
    </div>
  );
}

export default function Hud({ s }: { s: HudState }) {
  const lowHp = s.hp > 0 && s.hp <= 30;
  const emptyAll = s.ammo === 0 && s.reserve === 0;
  return (
    <div className="pointer-events-none absolute inset-0 select-none text-white">
      {/* damage vignette */}
      <div className="absolute inset-0" style={{ opacity: Math.min(1, s.dmgFlash * 1.2), boxShadow: "inset 0 0 220px 60px rgba(200,10,10,0.85)" }} />
      {lowHp && <div className="lowhp absolute inset-0" style={{ boxShadow: "inset 0 0 200px 40px rgba(160,0,0,0.7)" }} />}
      {/* subtle general vignette */}
      <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 180px 20px rgba(0,0,0,0.45)" }} />

      {/* damage indicators */}
      {s.indicators.map((i) => (
        <div key={i.id} className="indicator absolute inset-0 flex items-start justify-center" style={{ transform: `rotate(${i.angle}rad)` }}>
          <div
            className="mt-[16vh] h-14 w-64"
            style={{
              background: "radial-gradient(ellipse at 50% 100%, rgba(255,30,20,0.9) 0%, rgba(255,30,20,0.0) 70%)",
              clipPath: "polygon(0 0,100% 0,85% 100%,15% 100%)",
              filter: "blur(1px)",
            }}
          />
        </div>
      ))}

      <Scope ads={s.scope ? s.ads : 0} />
      <Crosshair s={s} />

      {/* hit marker */}
      {s.hitId > 0 && (
        <div key={s.hitId} className="hitmarker absolute left-1/2 top-1/2">
          {[45, 135, 225, 315].map((a) => (
            <div
              key={a}
              className="absolute h-[10px] w-[2.5px]"
              style={{
                background: s.hitKind === 2 ? "#ff3b30" : s.hitKind === 1 ? AMBER : "#ffffff",
                transform: `rotate(${a}deg) translateY(-12px)`,
                transformOrigin: "50% 50%",
                left: -1,
                top: -5,
                boxShadow: "0 0 3px rgba(0,0,0,.8)",
              }}
            />
          ))}
        </div>
      )}

      {/* top-left radar */}
      <div className="absolute left-5 top-5 flex flex-col gap-3">
        <Radar s={s} />
        <div className="mono text-[11px] tracking-widest text-emerald-300/80">
          <div>
            POS · {Math.round(s.heading * 57.3) % 360 < 0 ? (Math.round(s.heading * 57.3) % 360) + 360 : Math.round(s.heading * 57.3) % 360}°
          </div>
          <div className="text-white/40">{s.fps} FPS</div>
        </div>
      </div>

      {/* top-center wave */}
      <div className="absolute left-1/2 top-5 -translate-x-1/2 text-center">
        <div className="flex items-center gap-4 bg-black/45 px-6 py-2 ring-1 ring-white/10 backdrop-blur-sm [clip-path:polygon(12px_0,calc(100%-12px)_0,100%_100%,0_100%)]">
          <div className="text-[11px] uppercase tracking-[0.3em] text-white/60">Wave</div>
          <div className="mono text-3xl font-bold leading-none" style={{ color: AMBER }}>
            {String(s.wave).padStart(2, "0")}
          </div>
          <div className="h-6 w-px bg-white/20" />
          <div className="text-[11px] uppercase tracking-[0.3em] text-white/60">Hostiles</div>
          <div className="mono text-3xl font-bold leading-none text-red-400">{s.remaining}</div>
        </div>
        {s.intermission >= 0 && (
          <div className="mono mt-2 text-sm tracking-[0.3em] text-emerald-300">NEXT WAVE IN {Math.ceil(s.intermission)}s</div>
        )}
      </div>

      {/* top-right score and feed */}
      <div className="absolute right-5 top-5 flex w-80 flex-col items-end gap-2">
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-[0.3em] text-white/60">Score</div>
          <div className="mono text-4xl font-bold leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{s.score.toLocaleString()}</div>
          <div className="mono mt-1 text-xs tracking-widest text-white/60">
            KILLS {s.kills} · HEADSHOTS {s.headshots}
          </div>
        </div>
        <div className="mt-2 flex w-full flex-col items-end gap-1">
          {s.feed.map((f) => (
            <div key={f.id} className="feed mono max-w-full bg-black/50 px-3 py-1 text-[11px] tracking-wide text-white/90 ring-1 ring-white/10 backdrop-blur-sm">
              {f.text}
            </div>
          ))}
        </div>
      </div>

      {/* banner */}
      {s.bannerId > 0 && (
        <div key={s.bannerId} className="banner absolute left-0 right-0 top-[22%] text-center">
          <div className="text-6xl font-bold uppercase tracking-[0.35em] drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]" style={{ color: s.banner.includes("CLEARED") ? "#7ee2a0" : AMBER }}>
            {s.banner}
          </div>
          <div className="mt-3 text-sm uppercase tracking-[0.5em] text-white/80 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">{s.bannerSub}</div>
        </div>
      )}

      {/* reload / prompts */}
      <div className="absolute left-1/2 top-[62%] -translate-x-1/2 text-center">
        {s.reload >= 0 && (
          <div className="w-48">
            <div className="mono mb-1 text-xs tracking-[0.4em] text-white/80">RELOADING</div>
            <div className="h-[3px] w-full bg-white/20">
              <div className="h-full bg-white" style={{ width: `${s.reload * 100}%` }} />
            </div>
          </div>
        )}
        {s.reload < 0 && emptyAll && <div className="mono text-sm font-bold tracking-[0.4em] text-red-400">NO AMMO</div>}
        {s.reload < 0 && !emptyAll && s.ammo === 0 && <div className="mono text-sm font-bold tracking-[0.4em] text-red-400">PRESS R TO RELOAD</div>}
        {s.reload < 0 && s.ammo > 0 && s.lowAmmo && s.reserve > 0 && <div className="mono text-xs tracking-[0.4em] text-amber-300/90">LOW AMMO · R</div>}
      </div>

      {/* bottom-left vitals */}
      <div className="absolute bottom-6 left-6 flex flex-col gap-2">
        <Bar value={s.hp} color={s.hp > 30 ? "#e8e8e8" : "#ff3b30"} label="Health" icon="✚" />
        <Bar value={s.armor} color="#4aa0ff" label="Armor" icon="◈" />
      </div>

      {/* bottom-right weapon */}
      <div className="absolute bottom-6 right-6 flex flex-col items-end gap-2">
        <div className="flex gap-1.5">
          {s.weaponNames.map((n, i) => (
            <div
              key={n}
              className={`mono flex h-8 items-center gap-2 px-3 text-[10px] tracking-widest ring-1 ${
                i === s.weaponIdx ? "bg-amber-400/90 text-black ring-amber-300" : "bg-black/40 text-white/60 ring-white/15"
              }`}
            >
              <span className="font-bold">{i + 1}</span>
              <span className="hidden sm:inline">{n.split(" ")[0]}</span>
            </div>
          ))}
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-[0.3em] text-white/70">{s.weaponName}</div>
          <div className="mono text-[10px] tracking-widest text-white/40">{s.caliber}</div>
        </div>
        <div className="flex items-end gap-3">
          <div className="mono text-7xl font-bold leading-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.9)]" style={{ color: s.ammo === 0 ? "#ff3b30" : s.lowAmmo ? "#ffb02e" : "#fff" }}>
            {String(s.ammo).padStart(2, "0")}
          </div>
          <div className="mono mb-1 text-2xl text-white/60">/ {s.reserve}</div>
        </div>
        <div className="flex items-center gap-1.5 text-xs tracking-widest text-white/70">
          <span className="mono">G</span>
          <span className="uppercase">Frag</span>
          <div className="flex gap-1">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className={`h-4 w-2.5 rounded-sm ${i < s.grenades ? "bg-lime-500" : "bg-white/15"}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
