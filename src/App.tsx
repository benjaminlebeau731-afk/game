import { useEffect, useRef, useState } from "react";
import { Game, HudState, Status } from "./game/Game";
import Hud from "./components/Hud";

const AMBER = "#f2b632";

const CONTROLS: [string, string][] = [
  ["W A S D", "Move"],
  ["MOUSE", "Aim"],
  ["L-CLICK", "Fire"],
  ["R-CLICK", "Aim down sights"],
  ["SHIFT", "Sprint"],
  ["SPACE", "Jump / vault"],
  ["C", "Crouch"],
  ["R", "Reload"],
  ["G", "Throw frag"],
  ["1 – 4 / WHEEL", "Switch weapon"],
  ["P / ESC", "Pause"],
];

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-3 text-xs uppercase tracking-[0.25em] text-white/70">
      <span className="w-28">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="w-40" />
      <span className="mono w-10 text-right text-white/90">{value.toFixed(2)}</span>
    </label>
  );
}

function Button({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group relative cursor-pointer overflow-hidden bg-amber-400 px-12 py-4 text-lg font-bold uppercase tracking-[0.35em] text-black transition hover:bg-amber-300 active:scale-[0.98] [clip-path:polygon(14px_0,100%_0,calc(100%-14px)_100%,0_100%)]"
    >
      {children}
    </button>
  );
}

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [status, setStatus] = useState<Status>("menu");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sens, setSens] = useState(1);
  const [vol, setVol] = useState(0.7);

  useEffect(() => {
    if (!mount.current) return;
    let game: Game | null = null;
    // let the loading screen paint before heavy procedural generation
    const t = setTimeout(() => {
      try {
        game = new Game(mount.current!, (s) => setHud(s), (s) => setStatus(s));
        gameRef.current = game;
        setReady(true);
      } catch (e: any) {
        console.error(e);
        setError(e?.message ?? String(e));
      }
    }, 60);
    return () => {
      clearTimeout(t);
      game?.dispose();
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    gameRef.current?.setSensitivity(sens);
  }, [sens, ready]);
  useEffect(() => {
    gameRef.current?.setVolume(vol);
  }, [vol, ready]);

  const g = () => gameRef.current;

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <div ref={mount} className="absolute inset-0" />

      {hud && (status === "playing" || status === "paused" || status === "dead") && <Hud s={hud} />}

      {/* loading */}
      {!ready && !error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0b0b0a] text-white">
          <div className="text-5xl font-bold uppercase tracking-[0.4em]" style={{ color: AMBER }}>
            Iron Dust
          </div>
          <div className="mono mt-6 text-xs tracking-[0.5em] text-white/50">GENERATING TERRAIN · TEXTURES · ARMORY…</div>
          <div className="mt-4 h-[2px] w-64 overflow-hidden bg-white/10">
            <div className="h-full w-1/3 animate-[sweep_1s_linear_infinite] bg-amber-400" style={{ animation: "loadbar 1.1s ease-in-out infinite alternate" }} />
          </div>
          <style>{`@keyframes loadbar{from{margin-left:0}to{margin-left:66%}}`}</style>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black p-8 text-center text-white">
          <div className="text-2xl font-bold text-red-400">Unable to start renderer</div>
          <div className="mono max-w-xl text-sm text-white/60">{error}</div>
          <div className="text-sm text-white/50">This game requires a WebGL-capable browser.</div>
        </div>
      )}

      {/* main menu */}
      {ready && status === "menu" && (
        <div className="fadein grain absolute inset-0 flex items-center justify-center text-white" style={{ background: "radial-gradient(ellipse at 30% 50%, rgba(0,0,0,0.35), rgba(0,0,0,0.88) 75%), linear-gradient(90deg, rgba(0,0,0,0.75), rgba(0,0,0,0.2))" }}>
          <div className="flex w-full max-w-6xl items-center justify-between gap-10 px-10">
            <div>
              <div className="mono mb-3 text-xs tracking-[0.6em] text-white/50">TACTICAL COMPOUND DEFENSE · SURVIVAL</div>
              <h1 className="text-[clamp(4rem,11vw,9rem)] font-bold uppercase leading-[0.85] tracking-tight" style={{ textShadow: "0 6px 30px rgba(0,0,0,0.8)" }}>
                Iron
                <br />
                <span style={{ color: AMBER }}>Dust</span>
              </h1>
              <p className="mt-6 max-w-md text-sm leading-relaxed tracking-wide text-white/70">
                Hostile forces are breaching Outpost Kestrel. Hold the compound through endless waves — use cover, the rooftops and the explosive barrels. Headshots drop enemies faster. Resupply between waves.
              </p>
              <div className="mt-8 flex flex-col items-start gap-5">
                <Button onClick={() => g()?.start()}>Deploy</Button>
                <div className="flex flex-col gap-2">
                  <Slider label="Sensitivity" value={sens} min={0.2} max={3} step={0.05} onChange={setSens} />
                  <Slider label="Volume" value={vol} min={0} max={1} step={0.05} onChange={setVol} />
                </div>
              </div>
            </div>
            <div className="hidden w-[22rem] shrink-0 bg-black/55 p-6 ring-1 ring-white/10 backdrop-blur-sm md:block">
              <div className="mb-4 text-xs uppercase tracking-[0.4em]" style={{ color: AMBER }}>
                Controls
              </div>
              <div className="flex flex-col gap-2.5">
                {CONTROLS.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between text-sm">
                    <span className="mono bg-white/10 px-2 py-0.5 text-xs text-white">{k}</span>
                    <span className="uppercase tracking-widest text-white/70">{v}</span>
                  </div>
                ))}
              </div>
              <div className="mt-5 border-t border-white/10 pt-4 text-[11px] leading-relaxed tracking-wider text-white/45">
                ARMORY · M4A1 carbine · M9 pistol · M870 shotgun · SR-25 marksman rifle · frag grenades
              </div>
            </div>
          </div>
        </div>
      )}

      {/* pause */}
      {status === "paused" && (
        <div className="fadein absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/70 text-white backdrop-blur-sm">
          <div className="text-6xl font-bold uppercase tracking-[0.4em]">Paused</div>
          <Button onClick={() => g()?.resume()}>Resume</Button>
          <div className="flex flex-col gap-2">
            <Slider label="Sensitivity" value={sens} min={0.2} max={3} step={0.05} onChange={setSens} />
            <Slider label="Volume" value={vol} min={0} max={1} step={0.05} onChange={setVol} />
          </div>
          <div className="mono text-xs tracking-[0.3em] text-white/40">CLICK RESUME TO CAPTURE MOUSE</div>
        </div>
      )}

      {/* death */}
      {status === "dead" && hud && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 text-white" style={{ animation: "fadein 1.6s 0.9s ease-out both", background: "radial-gradient(ellipse at center, rgba(60,0,0,0.55), rgba(0,0,0,0.92))" }}>
          <div className="mono text-xs tracking-[0.6em] text-red-400/80">SIGNAL LOST</div>
          <div className="text-7xl font-bold uppercase tracking-[0.3em] text-red-500">KIA</div>
          <div className="grid grid-cols-2 gap-x-12 gap-y-3 bg-black/50 p-6 ring-1 ring-white/10 sm:grid-cols-4">
            {[
              ["Wave", hud.wave],
              ["Kills", hud.kills],
              ["Headshots", hud.headshots],
              ["Accuracy", `${hud.accuracy}%`],
            ].map(([k, v]) => (
              <div key={k as string} className="text-center">
                <div className="text-[10px] uppercase tracking-[0.3em] text-white/50">{k}</div>
                <div className="mono text-3xl font-bold">{v}</div>
              </div>
            ))}
          </div>
          <div className="text-center">
            <div className="text-[11px] uppercase tracking-[0.4em] text-white/50">Final score</div>
            <div className="mono text-5xl font-bold" style={{ color: AMBER }}>
              {hud.score.toLocaleString()}
            </div>
          </div>
          <Button onClick={() => g()?.restart()}>Redeploy</Button>
        </div>
      )}
    </div>
  );
}
