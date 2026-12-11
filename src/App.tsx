import { useCallback, useEffect, useRef, useState } from "react";
import { loadAssets } from "./game/assets";
import { Game } from "./game/Game";
import { DEFAULT_SETTINGS, type GameStatus, type Settings, type Snapshot } from "./game/types";
import Hud from "./ui/Hud";
import { ControlsPanel, GameOver, Loading, MainMenu, PauseMenu, SettingsPanel, Shop } from "./ui/Menus";

const KEY = "irondust_settings";

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS;
}

type Panel = "none" | "settings" | "controls";

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<GameStatus>("menu");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [panel, setPanel] = useState<Panel>("none");
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    loadAssets(setProgress)
      .then(() => setReady(true))
      .catch((e) => setError("Failed to load game assets: " + (e?.message ?? e)));
  }, []);

  const quality = settings.quality;
  useEffect(() => {
    if (!ready || !mount.current) return;
    let g: Game;
    try {
      g = new Game(mount.current, settingsRef.current, { onState: setSnap, onStatus: setStatus });
    } catch (e) {
      setError("Could not start the 3D renderer. WebGL is required. " + ((e as Error)?.message ?? ""));
      return;
    }
    gameRef.current = g;
    setStatus("menu");
    (window as unknown as { __game?: Game }).__game = g;
    return () => {
      g.dispose();
      gameRef.current = null;
    };
  }, [ready, quality]);

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* ignore */
    }
    gameRef.current?.applySettings(s);
  }, []);

  // keyboard shortcuts for overlays that run with the cursor free
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g) return;
      if (g.status === "shop" && (e.code === "KeyB" || e.code === "Escape")) g.closeShop(false);
      else if (g.status === "paused" && e.code === "KeyP") g.resume();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const g = gameRef.current;
  const inGame = status === "playing" || status === "paused" || status === "shop" || status === "dead";

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0c0a]">
      <div ref={mount} className="absolute inset-0" />
      {(!ready || error) && <Loading progress={progress} error={error} />}

      {ready && !error && snap && inGame && status !== "shop" && <Hud s={snap} settings={settings} walls={g?.radarRects ?? []} />}

      {ready && !error && status === "menu" && panel === "none" && (
        <MainMenu best={snap?.best ?? 0} onStart={() => g?.start()} onSettings={() => setPanel("settings")} onControls={() => setPanel("controls")} />
      )}

      {status === "paused" && panel === "none" && (
        <PauseMenu locked={!!snap?.locked} onResume={() => g?.resume()} onSettings={() => setPanel("settings")} onControls={() => setPanel("controls")} onQuit={() => g?.toMenu()} />
      )}

      {status === "dead" && snap && snap.deadT > 1.8 && <GameOver s={snap} onRestart={() => g?.start()} onMenu={() => g?.toMenu()} />}

      {status === "shop" && snap && <Shop s={snap} items={snap.shop} onBuy={(id) => g?.buy(id)} onClose={() => g?.closeShop(false)} onDeploy={() => g?.closeShop(true)} />}

      {panel === "settings" && <SettingsPanel settings={settings} onChange={updateSettings} onBack={() => setPanel("none")} canChangeQuality={status === "menu"} />}
      {panel === "controls" && <ControlsPanel onBack={() => setPanel("none")} />}
    </div>
  );
}
