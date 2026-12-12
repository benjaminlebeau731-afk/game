import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { loadAssets } from "./game/assets";
import { Game } from "./game/Game";
import { normaliseGfx, structuralKey } from "./game/graphics";
import { Party } from "./game/net/party";
import { loadProfile, saveProfile, type Profile } from "./game/profile";
import { DEFAULT_SETTINGS, type GameStatus, type Settings, type Snapshot } from "./game/types";
import { CharacterScreen } from "./ui/Character";
import { MapSelect } from "./ui/Maps";
import { MAPS, type MapId } from "./game/maps";
import Hud from "./ui/Hud";
import { ControlsPanel, GameOver, Loading, MainMenu, PauseMenu, SettingsPanel, Shop } from "./ui/Menus";
import { DownedOverlay, JoinPanel, LobbyUI, ResultsPanel } from "./ui/Multiplayer";
import { AudioPanel, CreditsPanel, GraphicsPanel, MultiplayerPanel } from "./ui/Panels";

const KEY = "irondust_settings_v3";
const LEGACY_KEY = "irondust_settings_v2";
const MAP_KEY = "irondust_map";

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (raw) {
      const o = JSON.parse(raw);
      return { ...DEFAULT_SETTINGS, ...o, gfx: normaliseGfx(o.gfx) };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_SETTINGS, gfx: normaliseGfx(DEFAULT_SETTINGS.gfx) };
}

type Panel = "none" | "maps" | "settings" | "audio" | "graphics" | "controls" | "credits" | "multiplayer" | "join";
const MATCH_STATES: GameStatus[] = ["playing", "paused", "dead", "shop", "results"];

export default function App() {
  const mount = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<GameStatus>("menu");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const [panel, setPanel] = useState<Panel>("none");
  const [buildKey, setBuildKey] = useState(() => structuralKey(loadSettings().gfx));
  const [rebuilding, setRebuilding] = useState(false);
  const [fade, setFade] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mapId, setMapId] = useState<MapId>(() => {
    try {
      const v = localStorage.getItem(MAP_KEY) as MapId | null;
      return v && MAPS[v] ? v : "compound";
    } catch {
      return "compound";
    }
  });
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const buildKeyRef = useRef(buildKey);
  const wasConnected = useRef(false);
  const partyRef = useRef<Party | null>(null);
  if (!partyRef.current) partyRef.current = new Party(profile);
  const party = partyRef.current;

  useEffect(() => {
    loadAssets(setProgress)
      .then(() => setReady(true))
      .catch((e) => setError("Failed to load game assets: " + (e?.message ?? e)));
  }, []);

  // (re)create the game when assets are ready or when the shadow technique changes
  useEffect(() => {
    if (!ready || !mount.current) return;
    let g: Game;
    try {
      g = new Game(mount.current, settingsRef.current, { onState: setSnap, onStatus: setStatus }, party, profileRef.current);
    } catch (e) {
      setError("Could not start the 3D renderer. WebGL2 is required. " + ((e as Error)?.message ?? ""));
      return;
    }
    gameRef.current = g;
    setStatus(g.status);
    setRebuilding(false);
    (window as unknown as { __game?: Game; __party?: Party }).__game = g;
    (window as unknown as { __party?: Party }).__party = party;
    if (party.active && party.members.length && party.phase === "lobby") g.enterLobby();
    return () => {
      g.dispose();
      gameRef.current = null;
    };
  }, [ready, buildKey, party]);

  // party wiring
  useEffect(() => {
    party.onStart = (m) => gameRef.current?.startNetMatch(m.mode, m.map);
    party.onToLobby = () => gameRef.current?.enterLobby();
    const unsub = party.subscribe(() => {
      bump();
      const g = gameRef.current;
      if (!g) return;
      if (party.role === "guest" && party.join.state === "connected" && party.members.length) {
        wasConnected.current = true;
        if (!MATCH_STATES.includes(g.status) && g.status !== "lobby") {
          g.enterLobby();
          setPanel("none");
        }
      }
      if (party.role === "guest" && party.closedReason && wasConnected.current) {
        const reason = party.closedReason;
        wasConnected.current = false;
        party.reset();
        g.toMenu();
        setNotice(reason);
      }
    });
    return () => {
      unsub();
    };
  }, [party]);

  const go = useCallback((fn: () => void) => {
    setFade(true);
    window.setTimeout(() => {
      fn();
      window.setTimeout(() => setFade(false), 120);
    }, 300);
  }, []);

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* ignore */
    }
    const k = structuralKey(s.gfx);
    if (k !== buildKeyRef.current) {
      buildKeyRef.current = k;
      setRebuilding(true);
      setBuildKey(k);
    } else gameRef.current?.applySettings(s);
  }, []);

  const updateProfile = useCallback(
    (p: Profile) => {
      setProfile(p);
      saveProfile(p);
      gameRef.current?.previewProfile(p);
      if (party.active) party.updateProfile(p);
    },
    [party]
  );

  // keyboard shortcuts for overlays that run with the cursor free
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g || (e.target as HTMLElement)?.closest?.("input,textarea")) return;
      if (g.status === "shop" && (e.code === "KeyB" || e.code === "Escape")) g.closeShop(false);
      else if (g.status === "paused" && e.code === "KeyP") g.resume();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const g = gameRef.current;
  const inGame = status === "playing" || status === "paused" || status === "dead" || status === "shop";
  const back = () => {
    setPanel("none");
    g?.setShot("main");
  };
  const open = (p: Panel, shot: string) => {
    setPanel(p);
    g?.setShot(shot);
  };
  const leaveParty = () => {
    party.leave();
    wasConnected.current = false;
    go(() => {
      gameRef.current?.toMenu();
      setPanel("none");
    });
  };
  const canStructural = status === "menu" || status === "lobby" || status === "character";
  const mpMode = snap?.mode ?? "solo";

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0b0c0a]">
      <div ref={mount} className="absolute inset-0" />
      {(!ready || error) && <Loading progress={progress} error={error} />}

      {ready && !error && snap && inGame && status !== "shop" && <Hud s={snap} settings={settings} walls={g?.radarRects ?? []} />}

      {ready && !error && status === "menu" && panel === "none" && (
        <MainMenu
          best={snap?.best ?? 0}
          name={profile.name}
          onItem={(id) => {
            g?.audio.init();
            if (id === "play") open("maps", "main");
            else if (id === "character") go(() => g?.openCharacter(profile));
            else if (id === "multiplayer") open("multiplayer", "multiplayer");
            else if (id === "settings") open("settings", "settings");
            else if (id === "audio") open("audio", "settings");
            else if (id === "graphics") open("graphics", "settings");
            else if (id === "credits") open("credits", "credits");
          }}
        />
      )}

      {status === "character" && <CharacterScreen game={g} profile={profile} onChange={updateProfile} onDone={() => go(() => g?.closeCharacter())} />}

      {status === "lobby" && party.active && (
        <LobbyUI
          party={party}
          selfName={profile.name}
          onStart={() => party.startMatch()}
          onLeave={leaveParty}
        />
      )}

      {status === "paused" && panel === "none" && (
        <PauseMenu
          mode={mpMode}
          isHost={party.isHost}
          onResume={() => g?.resume()}
          onSettings={() => setPanel("settings")}
          onGraphics={() => setPanel("graphics")}
          onControls={() => setPanel("controls")}
          onEnd={() => g?.mp.finish("victory")}
          onQuit={() => (mpMode === "solo" ? g?.toMenu() : leaveParty())}
        />
      )}

      {status === "dead" && snap && mpMode === "solo" && snap.deadT > 1.8 && <GameOver s={snap} onRestart={() => g?.start(g.mapId)} onMenu={() => g?.toMenu()} />}
      {status === "dead" && snap && mpMode !== "solo" && snap.match?.phase !== "results" && <DownedOverlay mode={mpMode === "duel" ? "duel" : "coop"} respawn />}

      {status === "results" && (
        <ResultsPanel match={snap?.match ?? null} selfId={snap?.selfId ?? 0} isHost={party.isHost} onRematch={() => party.rematch()} onLobby={() => party.backToLobby()} onLeave={leaveParty} />
      )}

      {status === "shop" && snap && <Shop s={snap} items={snap.shop} onBuy={(id) => g?.buy(id)} onClose={() => g?.closeShop(false)} onDeploy={() => g?.closeShop(true)} />}

      {panel === "maps" && status === "menu" && (
        <MapSelect
          game={g}
          selected={mapId}
          onSelect={(id) => {
            setMapId(id);
            try {
              localStorage.setItem(MAP_KEY, id);
            } catch {
              /* ignore */
            }
          }}
          onBack={back}
          onDeploy={() => {
            setPanel("none");
            go(() => g?.start(mapId));
          }}
        />
      )}
      {panel === "multiplayer" && (
        <MultiplayerPanel
          onBack={back}
          onHost={() => {
            party.startHost(profile);
            go(() => {
              gameRef.current?.enterLobby();
              setPanel("none");
            });
          }}
          onJoin={() => setPanel("join")}
        />
      )}
      {panel === "join" && <JoinPanel party={party} profile={profile} onBack={() => open("multiplayer", "multiplayer")} />}
      {panel === "settings" && <SettingsPanel settings={settings} onChange={updateSettings} onBack={status === "paused" ? () => setPanel("none") : back} />}
      {panel === "audio" && <AudioPanel settings={settings} onChange={updateSettings} onBack={back} />}
      {panel === "graphics" && <GraphicsPanel settings={settings} onChange={updateSettings} onBack={status === "paused" ? () => setPanel("none") : back} canStructural={canStructural} />}
      {panel === "credits" && <CreditsPanel onBack={back} />}
      {panel === "controls" && <ControlsPanel onBack={() => setPanel("none")} />}

      {notice && (
        <div className="absolute left-1/2 top-6 z-40 flex max-w-[640px] -translate-x-1/2 items-center gap-4 border border-red-500/50 bg-red-950/90 px-5 py-3 font-display text-white shadow-2xl">
          <div className="text-sm font-semibold uppercase tracking-widest">{notice}</div>
          <button className="text-2xl leading-none text-white/70 hover:text-white" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
      {rebuilding && <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 font-display text-2xl font-bold uppercase tracking-[0.4em] text-amber-300">Applying graphics…</div>}
      <div className={`pointer-events-none absolute inset-0 z-[45] bg-black transition-opacity duration-300 ${fade ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}
