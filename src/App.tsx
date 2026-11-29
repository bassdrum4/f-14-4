import { useEffect, useRef, useState } from "react";
import { Sim } from "./sim/engine";
import { UiRoot } from "./ui/menus";
import { loadSettings, saveSettings, type Settings } from "./settings";
import { createFlightAnalytics } from "./analytics";
import { flushFeedback } from "./feedback/feedback";
import { initializeBoredAccount, pullGamestate } from "./accounts";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sim, setSim] = useState<Sim | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const latestSettings = useRef(settings);
  latestSettings.current = settings;

  useEffect(() => {
    if (!canvasRef.current) return;
    // The world is generated from the room code, so the sim starts on the
    // home islands and follows whatever room the pilot opens or joins. The
    // account name and callsign are applied where they are used (the lobby, the
    // roster and the feedback form), so there is nothing to restore here.
    const g = new Sim(canvasRef.current, settings);
    const telemetry = createFlightAnalytics(g, () => latestSettings.current);
    setSim(g);
    return () => {
      telemetry.dispose();
      g.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A report the collector could not take is queued in localStorage, and the
  // form tells the pilot it will retry. Nothing opens the feedback panel every
  // session, so the queue has to be retried once per app start or those reports
  // sit there forever. flushFeedback shares one in-flight run, so StrictMode's
  // second pass costs nothing.
  useEffect(() => {
    void flushFeedback();
  }, []);

  // The room can ask for a setting — today the host's mission profile, so every
  // pilot in a room flies the same fight. The UI owns settings, so apply it and
  // persist it here rather than letting the sim rewrite them behind the menu.
  useEffect(() => {
    if (!sim) return;
    return sim.subscribeSettings((s) => {
      setSettings(s);
      saveSettings(s);
      sim.applySettings(s);
    });
  }, [sim]);

  // Load the account-owned profile once, without replacing a sortie already underway.
  useEffect(()=>{
    if(!sim)return;let cancelled=false;
    void initializeBoredAccount().then(async account=>{
      if(!account?.bored||cancelled)return;
      const before=latestSettings.current;
      const result=await pullGamestate(account.username,before);
      if(!cancelled&&result.settings&&sim.phase==="menu"&&latestSettings.current===before){setSettings(result.settings);saveSettings(result.settings);sim.applySettings(result.settings);}
    });
    return ()=>{cancelled=true};
  },[sim]);
  const updateSettings = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
    sim?.applySettings(s);
  };

  return (
    <div className="app">
      <canvas ref={canvasRef} className="sim-canvas" />
      <UiRoot sim={sim} settings={settings} onSettings={updateSettings} />
    </div>
  );
}
