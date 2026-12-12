import { PRESETS, PRESET_INFO, PRESET_ORDER, type Gfx, type PresetName } from "../game/graphics";
import type { Settings } from "../game/types";
import { Btn, Panel, Seg, Slider } from "./Menus";

export function AudioPanel({ settings, onChange, onBack }: { settings: Settings; onChange: (s: Settings) => void; onBack: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  const pct = (v: number) => Math.round(v * 100) + "%";
  return (
    <Panel title="Audio" onBack={onBack}>
      <div className="flex w-[560px] max-w-full flex-col gap-5">
        <Slider label="Master volume" value={settings.volume} min={0} max={1} step={0.05} onChange={(v) => set("volume", v)} fmt={pct} />
        <Slider label="Effects" value={settings.sfxVolume} min={0} max={1} step={0.05} onChange={(v) => set("sfxVolume", v)} fmt={pct} />
        <Slider label="Music" value={settings.musicVolume} min={0} max={1} step={0.05} onChange={(v) => set("musicVolume", v)} fmt={pct} />
        <Slider label="Ambience" value={settings.ambienceVolume} min={0} max={1} step={0.05} onChange={(v) => set("ambienceVolume", v)} fmt={pct} />
        <div className="text-xs leading-relaxed text-white/45">Audio is synthesised in real time with the Web Audio API. Sound starts after your first click (browser policy).</div>
      </div>
    </Panel>
  );
}

const onOff = [
  { v: "off", l: "Off" },
  { v: "on", l: "On" },
];
const lvl3 = [
  { v: "0", l: "Off" },
  { v: "1", l: "Medium" },
  { v: "2", l: "High" },
];

export function GraphicsPanel({ settings, onChange, onBack, canStructural }: { settings: Settings; onChange: (s: Settings) => void; onBack: () => void; canStructural: boolean }) {
  const g = settings.gfx;
  const setG = (patch: Partial<Gfx>) => onChange({ ...settings, gfx: { ...g, ...patch, preset: "custom" } });
  const preset = (p: PresetName) => onChange({ ...settings, gfx: { ...PRESETS[p] } });
  const tog = (k: keyof Gfx) => ({ value: g[k] ? "on" : "off", options: onOff, onChange: (v: string) => setG({ [k]: v === "on" } as Partial<Gfx>) });
  const num = <K extends keyof Gfx>(k: K) => ({ value: String(g[k]), onChange: (v: string) => setG({ [k]: Number(v) } as unknown as Partial<Gfx>) });
  const info = g.preset === "custom" ? "Custom – individual settings modified." : PRESET_INFO[g.preset];
  const pct = (v: number) => Math.round(v * 100) + "%";
  const dpr = Math.min(window.devicePixelRatio || 1, g.dpr);
  const iw = Math.round(window.innerWidth * dpr * g.renderScale),
    ih = Math.round(window.innerHeight * dpr * g.renderScale);
  const Head = ({ children }: { children: string }) => <div className="col-span-full mt-2 border-b border-white/10 pb-1 text-xs font-semibold uppercase tracking-[0.3em] text-amber-300/80">{children}</div>;
  return (
    <Panel title="Graphics" onBack={onBack}>
      <div className="flex max-h-[68vh] w-[880px] max-w-[92vw] flex-col gap-5 overflow-y-auto pr-3">
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-[0.3em] text-white/50">Quality preset</div>
          <div className="grid grid-cols-6 gap-2">
            {PRESET_ORDER.map((p) => (
              <button
                key={p}
                disabled={!canStructural && (PRESETS[p].shadows !== g.shadows || PRESETS[p].shadowRes !== g.shadowRes || PRESETS[p].texQuality !== g.texQuality)}
                onClick={() => preset(p)}
                className={`border px-2 py-3 text-sm font-bold uppercase tracking-widest transition-all disabled:cursor-not-allowed disabled:opacity-30 ${
                  g.preset === p ? (p === "insane" ? "border-red-500 bg-red-500 text-black shadow-[0_0_24px_rgba(239,68,68,0.55)]" : "border-amber-400 bg-amber-400 text-black") : p === "insane" ? "border-red-500/60 text-red-300 hover:bg-red-500/10" : "border-white/20 text-white/75 hover:border-amber-400/70"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <div className="mt-2 min-h-[2.5rem] text-sm text-white/55">{info}</div>
          {!canStructural && <div className="text-xs text-amber-300/70">Shadow technique, shadow resolution and texture quality can only be changed from the main menu or lobby.</div>}
        </div>
        <div className="grid grid-cols-1 gap-x-10 gap-y-3 md:grid-cols-2">
          <Head>Resolution &amp; clarity</Head>
          <Slider label="Resolution scale" value={g.renderScale} min={0.5} max={2} step={0.05} onChange={(v) => setG({ renderScale: v })} fmt={pct} />
          <div className="flex items-center text-sm text-white/55">
            Internal render: <span className="ml-2 font-mono text-amber-300">{iw} × {ih}</span>
            {g.renderScale > 1.001 && <span className="ml-2 text-emerald-300">supersampled</span>}
          </div>
          <Seg label="Pixel ratio cap" {...num("dpr")} options={[{ v: "1", l: "1x" }, { v: "1.5", l: "1.5x" }, { v: "2", l: "2x" }]} />
          <Seg label="HDR post FX" {...tog("pipeline")} />
          <Seg label="Upscaling" value={g.upscaler} options={[{ v: "bilinear", l: "Bilinear" }, { v: "sharp", l: "Sharp (bicubic)" }]} onChange={(v) => setG({ upscaler: v as Gfx["upscaler"] })} />
          <Slider label="Sharpening" value={g.sharpen} min={0} max={1} step={0.05} onChange={(v) => setG({ sharpen: v })} fmt={pct} />
          <Seg label="Dynamic res" {...tog("dynRes")} />
          <Slider label="Dyn. res floor" value={g.dynMin} min={0.5} max={1.5} step={0.05} onChange={(v) => setG({ dynMin: v })} fmt={pct} />
          <Head>Anti-aliasing &amp; textures</Head>
          <Seg label="Anti-aliasing" value={g.aa} options={[{ v: "none", l: "None" }, { v: "fxaa", l: "FXAA" }, { v: "taa", l: "TAA" }]} onChange={(v) => setG({ aa: v as Gfx["aa"] })} />
          <Seg label="MSAA" {...num("msaa")} options={[{ v: "0", l: "Off" }, { v: "2", l: "2x" }, { v: "4", l: "4x" }, { v: "8", l: "8x" }]} />
          <Seg label="Texture quality" value={String(g.texQuality)} disabled={!canStructural} options={[{ v: "0", l: "Low" }, { v: "1", l: "Med" }, { v: "2", l: "High" }, { v: "3", l: "Ultra" }]} onChange={(v) => setG({ texQuality: Number(v) as Gfx["texQuality"] })} />
          <Seg label="Anisotropic" {...num("anisotropy")} options={[{ v: "1", l: "1x" }, { v: "4", l: "4x" }, { v: "8", l: "8x" }, { v: "16", l: "16x" }]} />
          <Head>Lighting</Head>
          <Seg label="Shadow quality" value={String(g.shadows)} disabled={!canStructural} options={[{ v: "0", l: "Off" }, { v: "1", l: "Single" }, { v: "2", l: "CSM 3" }, { v: "3", l: "CSM 4" }]} onChange={(v) => setG({ shadows: Number(v) as Gfx["shadows"] })} />
          <Seg label="Shadow map" value={String(g.shadowRes)} disabled={!canStructural} options={[{ v: "1024", l: "1K" }, { v: "2048", l: "2K" }, { v: "4096", l: "4K" }]} onChange={(v) => setG({ shadowRes: Number(v) as Gfx["shadowRes"] })} />
          <Seg label="Ambient occlusion" value={String(g.ao)} options={lvl3} onChange={(v) => setG({ ao: Number(v) as Gfx["ao"] })} />
          <Seg label="Global illumination" value={String(g.gi)} options={lvl3} onChange={(v) => setG({ gi: Number(v) as Gfx["gi"] })} />
          <Seg label="Reflections (SSR)" value={String(g.ssr)} options={lvl3} onChange={(v) => setG({ ssr: Number(v) as Gfx["ssr"] })} />
          <Seg label="Contact shadows" {...tog("contactShadows")} />
          <Seg label="Volumetric fog" {...tog("fog")} />
          <Seg label="Volumetric light" value={String(g.godrays)} options={lvl3} onChange={(v) => setG({ godrays: Number(v) as Gfx["godrays"] })} />
          <Slider label="Wet surfaces" value={g.wet} min={0} max={1} step={0.05} onChange={(v) => setG({ wet: v })} fmt={pct} />
          <Seg label="Particles / weather" value={String(g.particles)} options={[{ v: "0", l: "Off" }, { v: "1", l: "Some" }, { v: "2", l: "Full" }]} onChange={(v) => setG({ particles: Number(v) as Gfx["particles"] })} />
          <Head>Post-processing (optional effects)</Head>
          <Seg label="Bloom" {...tog("bloom")} />
          <Slider label="Bloom amount" value={g.bloomAmount} min={0} max={1} step={0.05} onChange={(v) => setG({ bloomAmount: v })} fmt={pct} />
          <Seg label="Motion blur" {...tog("motionBlur")} />
          <Slider label="Blur strength" value={g.mbStrength} min={0.05} max={1} step={0.05} onChange={(v) => setG({ mbStrength: v })} fmt={pct} />
          <Seg label="Depth of field" {...tog("dof")} />
          <Slider label="DoF strength" value={g.dofStrength} min={0.05} max={1} step={0.05} onChange={(v) => setG({ dofStrength: v })} fmt={pct} />
          <Seg label="Film grain" {...tog("grain")} />
        </div>
      </div>
    </Panel>
  );
}

export function CreditsPanel({ onBack }: { onBack: () => void }) {
  return (
    <Panel title="Credits" onBack={onBack}>
      <div className="max-w-[640px] space-y-4 text-white/75">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.35em] text-amber-300">Design · Engineering</div>
          <div className="text-lg">IRON DUST project team</div>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.35em] text-amber-300">Technology</div>
          <div className="text-sm leading-relaxed">React · TypeScript · Vite · Three.js (WebGL2) · custom HDR post-processing pipeline (SSAO, SSR, volumetric fog, light shafts, TAA, bloom) · cascaded shadow maps · direct WebRTC DataChannels for multiplayer · procedural Web Audio.</div>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.35em] text-amber-300">Networking</div>
          <div className="text-sm leading-relaxed">No servers handle game traffic. Parties are formed with a manual WebRTC offer/answer exchange, and gameplay flows peer-to-peer.</div>
        </div>
        <div className="text-xs uppercase tracking-[0.3em] text-white/35">Thanks for playing.</div>
      </div>
    </Panel>
  );
}

export function MultiplayerPanel({ onHost, onJoin, onBack }: { onHost: () => void; onJoin: () => void; onBack: () => void }) {
  return (
    <Panel title="Multiplayer" onBack={onBack}>
      <div className="w-[640px] max-w-full">
        <p className="mb-6 text-white/65">Play with friends over a direct peer-to-peer connection. No accounts, no servers – you just swap one short code.</p>
        <div className="grid grid-cols-2 gap-4">
          <button onClick={onHost} className="group border border-white/20 bg-white/[0.03] p-5 text-left transition-all hover:border-amber-400 hover:bg-amber-400/10">
            <div className="text-xs font-semibold uppercase tracking-[0.35em] text-amber-300">Step 1</div>
            <div className="text-3xl font-bold uppercase tracking-[0.18em]">Host party</div>
            <div className="mt-2 text-sm text-white/55">Create a party, get an invitation code and QR to send to your friend. You become the party leader.</div>
          </button>
          <button onClick={onJoin} className="group border border-white/20 bg-white/[0.03] p-5 text-left transition-all hover:border-amber-400 hover:bg-amber-400/10">
            <div className="text-xs font-semibold uppercase tracking-[0.35em] text-amber-300">Step 2</div>
            <div className="text-3xl font-bold uppercase tracking-[0.18em]">Join party</div>
            <div className="mt-2 text-sm text-white/55">Paste (or scan) the host's invitation. Your response code is generated automatically – send it back.</div>
          </button>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-4 text-sm text-white/50">
          <div>
            <b className="text-white/75">1V1</b> – a synchronised duel for two. First to 10 or best score at 5:00.
          </div>
          <div>
            <b className="text-white/75">CO-OP WAVES</b> – up to 4 operators defend the compound together.
          </div>
        </div>
      </div>
    </Panel>
  );
}

export { Btn };
