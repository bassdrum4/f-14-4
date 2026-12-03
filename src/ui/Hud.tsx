// HUD overlay: canvas-based pitch ladder + gauges + text readouts.
// Reads the Sim's HudSnapshot via useSyncExternalStore — no per-frame React
// state.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { headingUpPoint } from "./mapProjection";
import type { Sim, HudSnapshot } from "../sim/engine";
import type { ChatMsg } from "../net/multiplayer";
import { DEFAULT_SEED, activeTerrainSource } from "../sim/world";
import { flightHunt } from "../hunt";
import { compassHeading } from "./mapProjection";
import type { DaylightMode } from "../settings";
import { operationTitle, phaseObjective, operationProgress, type OperationHud } from "../sim/operations";

export function useHud(sim: Sim | null): HudSnapshot {
  const subscribe = (cb: () => void) => {
    if (!sim) return () => {};
    return sim.subscribeHud(() => cb());
  };
  return useSyncExternalStore(
    subscribe,
    () => (sim ? sim.snapshot : null),
    () => null,
  ) ?? EMPTY;
}

const EMPTY: HudSnapshot = {
  homeWorld: true,
  speedKt: 0, altFt: 0, mach: 0, headingDeg: 0, aoaDeg: 0, vsFpm: 0, gLoad: 1,
  throttlePct: 0, rpmPct: 0, ab: 0, abOn: false, gear: true, flaps: false, speedbrake: false,
  trim: 0.5, sweepDeg: 20, sweepable: false, rotorcraft: false, stalled: false, onGround: true, catPhase: "ready",
  catProgress: 0, pitchDeg: 0, rollDeg: 0, cameraMode: "chase", flightTime: 0,
  distCarrierKm: 0, bearingCarrierDeg: 0, carrierName: "—", distFieldKm: 0,
  bearingFieldDeg: 0, worldLabel: "Procedural islands", worldSeed: DEFAULT_SEED,
  radarAltFt: 0,
  playerX: 0, playerZ: 0, playerHeadingDeg: 0, carrierMarkers: [],
  fieldX: 0, fieldZ: 0, fieldHeadingDeg: 0, fieldLengthM: 0, worldExtent: 12000,
  localHour: 12, dayPhase: "day",
  dfActive: false, dfStrike: false, dfHull: 100, dfKills: 0, dfWave: 1, dfBandits: 0,
  dfNearestKm: 0, dfNearestBrgDeg: 0, enemyMarkers: [],
  dfThreat: false, gunFiring: false, dfHitT: 0, dfConfirmation: null, dfDamageT: 0, dfSpots: [],
  aircraftName: "F-14A TOMCAT",
  dfBombs: 0, dfBombsMax: 6, dfBombsAway: 0, dfCarrier: null,
  dfMissiles: 0, dfMissilesMax: 0,
  dfFlares: 0, dfFlaresMax: 0, dfIncoming: null,
  glide: null,
  glideCue: false, glideCueKey: "L",
  dfBombTracks: [], dfBombTargets: [], dfDesignated: null,
  dfReleased: null, dfLanded: null, pod: false, bigMap: false,
  weather: "clear", weatherLabel: "CLEAR",
  spectating: false, spectateTarget: "", spectateKind: "", spectateIndex: 0, spectateCount: 0,
  pings: [], lsoCall: null, lsoGrade: null,
  tutorial: null,
  remotes: [], netStatus: "idle", netRoom: "", netHost: false, netPilots: 0,
};

export function Hud({ sim, daylight, minimap, ladder = true, gunCross = true }: {
  sim: Sim | null;
  daylight: DaylightMode;
  minimap: boolean;
  /** Green angle ladder over the middle of the view. */
  ladder?: boolean;
  /** Green gunsight cross + tracer ladder. */
  gunCross?: boolean;
}) {
  const hud = useHud(sim);
  return (
    <div className={hud.pod ? "hud-root pod" : "hud-root"}>
      <div className={"hud-top-center" + (hud.operation ? "" : " solo")}>
        {hud.operation && <OperationPanel key={hud.operation.state.id} sim={sim} hud={hud} operation={hud.operation} />}
        {hud.dfActive && <ThreatAlert hud={hud} />}
      </div>
      {hud.tutorial && (
        <div className={"tutorial-coach" + (hud.tutorial.complete ? " complete" : "")}>
          <span className="tutorial-kicker">TUTORIAL · {hud.tutorial.step}/{hud.tutorial.count}</span>
          <strong>{hud.tutorial.title}</strong>
          <p>{hud.tutorial.body}</p>
        </div>
      )}
      {hud.battle && <details className="battle-board">
        <summary><strong>HEAD-TO-HEAD</strong><span>ROOM {hud.netRoom} · {hud.battle.pilots.find(p => p.id === hud.battleSelf)?.kills ?? 0} K / {hud.battle.pilots.find(p => p.id === hud.battleSelf)?.deaths ?? 0} D</span></summary>
        <div className="battle-columns"><span>PILOT</span><span>K / D</span><span>HULL</span></div>
        {[...hud.battle.pilots].sort((a,b) => b.kills - a.kills).map(p => <div key={p.id} className={"battle-row" + (p.id === hud.battleSelf ? " self" : "")}><span>{p.name.toUpperCase()}{p.shield ? " ◇" : ""}</span><span>{p.kills} / {p.deaths}</span><span>{p.ready ? p.hp > 0 ? `${p.hp}%` : `${Math.ceil(p.respawnIn)}s` : "LOBBY"}</span></div>)}
        {hud.battle.pilots.find(p => p.id === hud.battleSelf)?.shield && <small>SPAWN SHIELD — WEAPONS LOCKED</small>}
        {hud.battle.pilots.find(p => p.id === hud.battleSelf)?.hp === 0 && <small>DOWN — RESPAWNING</small>}
      </details>}
      {hud.spectating && <div className="spectate-bar">
        <strong>SPECTATOR</strong>
        <span>{hud.spectateKind} · {hud.spectateTarget}</span>
        <small>VIEW {hud.spectateIndex}/{hud.spectateCount} · [N] NEXT</small>
      </div>}
      {!hud.pod && !hud.surfaceVessel && ladder && <PitchLadder hud={hud} />}
      {(!hud.pod || hud.surfaceVessel) && <TargetBoxes sim={sim} gunCross={gunCross} />}
      {hud.pod && !hud.surfaceVessel && <TargetPod sim={sim} />}
      {hud.surfaceVessel && <div className="ship-director"><strong>DESTROYER · BETA PHASE{hud.pod ? " · GUN DIRECTOR" : ""}</strong><div>GUN {Math.round(hud.turretBearingDeg ?? 0)}° · ELEV {Math.round(hud.turretElevationDeg ?? 0)}° · VLS {hud.dfMissiles}/{hud.dfMissilesMax}</div><small>{hud.shipControls}</small></div>}
      {hud.surfaceVessel && hud.pod && <div className="ship-reticle">+</div>}
      {!hud.pod && <Compass heading={hud.playerHeadingDeg} />}
      {minimap && !hud.pod && !hud.bigMap && <Minimap hud={hud} />}
      {!hud.pod && hud.bigMap && <Minimap hud={hud} big />}
      {sim?.phase === "flying" && hud.netStatus === "online" && <RadioOverlay sim={sim} />}
      <div className="hud-left">
        <Gauge label={hud.surfaceVessel ? "SHIP SPEED" : "AIRSPEED"} value={Math.round(hud.speedKt)} unit="KT" big />
        {!hud.surfaceVessel && Math.abs(hud.aoaDeg) > 13 &&
          <Gauge label="HIGH AOA" value={hud.aoaDeg.toFixed(1)} unit="°" warn />}
        {!hud.surfaceVessel && (hud.gLoad > 7.5 || hud.gLoad < -1) &&
          <Gauge label="G LIMIT" value={hud.gLoad.toFixed(1)} warn />}
        {hud.dfActive && <Gauge label="HULL" value={hud.dfHull} unit="%" warn={hud.dfHull <= 30} />}
        {hud.dfCarrier && hud.dfCarrier.status !== "sunk" && hud.dfCarrier.hp <= 34 &&
          <Gauge label="CARRIER DAMAGE" value={hud.dfCarrier.hp} unit="%" warn />}
      </div>
      <div className="hud-right">
        {!hud.surfaceVessel && <Gauge label="ALT" value={Math.round(hud.altFt).toLocaleString()} unit="FT" big />}
        <Gauge label="HDG" value={String(Math.round(hud.headingDeg)).padStart(3, "0")} unit="°" />
        {!hud.surfaceVessel && !hud.onGround && hud.radarAltFt < 500 &&
          <Gauge label="LOW ALT" value={Math.round(hud.radarAltFt)} unit="FT" warn />}
      </div>
      <div className="hud-bottom">
        <div className="hud-eng"><ThrottleBar pct={hud.throttlePct} ab={hud.ab} collective={hud.rotorcraft} /></div>
        <div className="hud-toggles">
          {!hud.surfaceVessel && <>
            {!hud.onGround && hud.gear && <Tag on text="GEAR" />}
            {!hud.rotorcraft && <>
              {hud.flaps && <Tag on text="FLAPS" />}
              {hud.speedbrake && <Tag on text="S-BRAKE" />}
              {(hud.trim > 0.52 || hud.trim < 0.48) && <Tag on text="TRIM" />}
              {(hud.abOn || hud.ab > 0.05) && <Tag on={hud.ab > 0.05} warn={hud.abOn && hud.ab <= 0.05} text="AB" />}
            </>}
          </>}
        </div>
        <div className="hud-nav">
          {!hud.operation && !hud.battle && hud.dfActive &&
            <div>{hud.dfStrike ? "TARGETS" : "BANDITS"} {hud.dfBandits} · {hud.dfStrike ? "CLEARED" : "KILLS"} {hud.dfKills} · NEAREST {hud.dfNearestKm.toFixed(1)} KM · {Math.round(hud.dfNearestBrgDeg)}°</div>}
          {!hud.operation && !hud.dfActive && !hud.battle &&
            (hud.homeWorld ? <div>{hud.distCarrierKm <= hud.distFieldKm ? `CARRIER ${hud.carrierName} · ${hud.distCarrierKm.toFixed(1)} KM · ${Math.round(hud.bearingCarrierDeg)}°` : `AIRFIELD · ${hud.distFieldKm.toFixed(1)} KM · ${Math.round(hud.bearingFieldDeg)}°`}</div> : null)}
          {!hud.spectating && <div className="hud-weapons">
            {hud.dfMissilesMax > 0 && <span>{hud.surfaceVessel ? "VLS" : "MSL"} {hud.dfMissiles}/{hud.dfMissilesMax}</span>}
            {!hud.surfaceVessel && hud.dfBombsMax > 0 && <span>BOMB {hud.dfBombs}/{hud.dfBombsMax}</span>}
            {hud.dfFlaresMax > 0 && <span>FLR {hud.dfFlares}/{hud.dfFlaresMax}</span>}
          </div>}
          {hud.dfDesignated && <div className="hud-laser">LASER · {hud.dfDesignated.km.toFixed(1)} KM</div>}
          {hud.netStatus === "online" && !hud.battle &&
            <div className="hud-net">ROOM {hud.netRoom} · {hud.remotes.length} WINGMEN</div>}
        </div>
      </div>
      {!hud.pod && <details className="hud-details">
        <summary>FLIGHT DATA</summary>
        <div className="hud-details-body">
          <strong>{hud.aircraftName} · {hud.cameraMode.toUpperCase()}</strong>
          {!hud.surfaceVessel && <>
            <div>MACH {hud.mach.toFixed(2)} · AOA {hud.aoaDeg.toFixed(1)}° · G {hud.gLoad.toFixed(1)}</div>
            <div>RADAR ALT {Math.round(hud.radarAltFt)} FT · V/S {Math.round(hud.vsFpm)} FPM</div>
            {hud.sweepable && <div>WING SWEEP {hud.sweepDeg}°</div>}
          </>}
          {hud.homeWorld && <>
          <div>CARRIER {hud.carrierName} · {hud.distCarrierKm.toFixed(1)} KM · {Math.round(hud.bearingCarrierDeg)}°</div>
          <div>FIELD {hud.distFieldKm.toFixed(1)} KM · {Math.round(hud.bearingFieldDeg)}°</div>
          </>}
          {hud.dfCarrier && <div>OPFOR CV {hud.dfCarrier.name} · {hud.dfCarrier.status.toUpperCase()} · {hud.dfCarrier.hp}% · {hud.dfCarrier.distKm.toFixed(1)} KM · {Math.round(hud.dfCarrier.brgDeg)}°{hud.dfCarrier.inbound > 0 ? ` · ${hud.dfCarrier.inbound} INBOUND` : ""}</div>}
          {!hud.surfaceVessel && hud.dfBombsMax > 0 && <div>BOMBS {hud.dfBombs}/{hud.dfBombsMax} · {hud.dfBombsAway} AWAY</div>}
          {hud.dfActive && <div>WAVE {hud.dfWave} · CONTACTS {hud.dfBandits} · KILLS {hud.dfKills}</div>}
          {hud.netStatus === "online" && hud.remotes.slice(0, 3).map(r =>
            <div key={r.name}>WING {r.name.toUpperCase()} · {r.km.toFixed(1)} KM · {Math.round(r.brgDeg)}°</div>)}
          <div>{hud.weatherLabel} · {formatClock(hud.localHour)} {daylight === "live" ? "HST" : "LOCAL"}</div>
          <div>KEYS: [M] MAP · [{hud.glideCueKey}] LANDING CUE · [ENTER] RADIO · [P] PING</div>
        </div>
      </details>}
      {hud.subsystems && <Subsystems subs={hud.subsystems} />}
      {!hud.pod && hud.glide && (
        <div className={"hud-glide-hint" + (hud.glideCue ? " on" : "")}>
          {hud.glideCue ? "GLIDESLOPE CUE ON" : "GLIDESLOPE CUE"} · [{hud.glideCue ? "HIDE " : "PRESS "}{hud.glideCueKey}]
        </div>
      )}
      {hud.lsoCall && <div className="hud-paddles">{hud.lsoCall}</div>}
      {hud.pings.length > 0 && <div className="hud-pings">
        {hud.pings.slice(-3).map(p => <div key={p.id} className={"hud-ping " + p.kind}>
          <b>{p.kind.toUpperCase()}</b> {p.from.toUpperCase()} · {p.label} · {p.km.toFixed(1)} KM {Math.round(p.brgDeg)}°
        </div>)}
      </div>}
      {hud.stalled && <div className="hud-stall">STALL</div>}
      {hud.catPhase === "ready" && (
        <div className="hud-cat ready">HOLD [SPACE] — CATAPULT LAUNCH</div>
      )}
      {hud.catPhase === "charging" && (
        <div className="hud-cat charging">CAT TENSION {Math.round(hud.catProgress * 100)}%</div>
      )}
      {hud.banner && !hud.operation && <div className="hud-banner">{hud.banner}</div>}
    </div>
  );
}

/**
 * The shoot-down calls. They are DOM, stacked under the mission panel, because
 * the one line that matters most in a fight must not end up painted behind a
 * campaign objective: a missile warning the pilot cannot read is not a warning.
 */
function ThreatAlert({ hud }: { hud: HudSnapshot }) {
  const inc = hud.dfIncoming;
  if (!inc) {
    return hud.dfThreat
      ? <div className="hud-guns-alert">{hud.battle ? "MISSILE INBOUND — BREAK" : "GUNS — BREAK"}</div>
      : null;
  }
  return (
    <div className="hud-missile-alert">
      <strong>MISSILE INBOUND</strong>
      <span>
        {inc.km.toFixed(1)} KM · {((inc.brgDeg + 360) % 360).toFixed(0)}° ·{" "}
        {inc.sec > 0 ? `~${Math.max(1, Math.ceil(inc.sec))} S TO IMPACT` : "OPENING"} · [Z] FLARES {hud.dfFlares}
      </span>
    </div>
  );
}

function OperationPanel({ sim, hud, operation: op }: { sim: Sim | null; hud: HudSnapshot; operation: OperationHud }) {
  const [recovering, setRecovering] = useState(false);
  const s = op.state, resolved = s.status === "success" || s.status === "failure";
  const timer = op.eta === null ? "" : `${Math.floor(op.eta / 60)}:${String(Math.floor(op.eta % 60)).padStart(2, "0")}`;
  return <div className={"operation-panel " + s.status} aria-live="polite" style={{ pointerEvents: sim?.phase === "flying" ? "auto" : "none" }}>
    <strong>{operationTitle(s)}</strong>
    <div>{phaseObjective(s)}</div>
    {timer && !resolved && op.eta !== null && op.eta < 60 && <b className="operation-warning">CONTACT / ARRIVAL {timer}</b>}
    {op.warning && <b className="operation-warning">{s.kind === "bastion" || s.phase === "bastion" ? "THREAT TRACKING — MASK OR BREAK" : "ESCORT TRACKING — BREAK OR SUPPRESS"}</b>}
    {(s.kind === "bastion" || (s.kind === "campaign" && s.phase === "bastion")) && (op.samLockProgress ?? 0) > 0 && <div className="iads-panel">
      <span className="lock">SAM LOCK <i><b style={{ width: `${Math.round((op.samLockProgress ?? 0) * 100)}%` }} /></i></span>
    </div>}
    {op.target && !resolved && <div className="operation-bearing">
      <span style={{ display: "inline-block", transform: `rotate(${op.target.bearing - hud.playerHeadingDeg}deg)` }}>▲</span>
      {op.target.label} · {op.target.km.toFixed(1)} KM · {Math.round(op.target.bearing)}°
    </div>}
    {!resolved && <details className="operation-more">
      <summary>MISSION DETAILS</summary>
      <div>{operationProgress(s, hud.carrierMarkers[s.fleetCarrier]?.name)}</div>
      {timer && <div>CONTACT / ARRIVAL {timer}</div>}
      {(s.kind === "bastion" || (s.kind === "campaign" && s.phase === "bastion")) &&
        <div>RADAR {op.radarOnline ? "ONLINE" : "SUPPRESSED"} · {op.terrainMasked ? "TERRAIN MASKED" : "EXPOSED"}</div>}
      {s.kind === "fleet" && op.target && <div>ALT {Math.round(op.target.altitudeFt).toLocaleString()} FT · CLOSURE {Math.round(op.target.closureKt)} KT</div>}
      {hud.banner && <div>{hud.banner}</div>}
    </details>}
    {resolved && !recovering && sim?.phase === "flying" && <div className="operation-actions">
      <button className="world-chip" onClick={() => sim?.finishOperation()}>FINISH OPERATION</button>
      {s.status === "success" && <button className="world-chip" onClick={() => setRecovering(true)}>RECOVER FOR BONUS</button>}
      {(hud.netStatus !== "online" || hud.netHost) && <button className="world-chip" onClick={() => s.status === "failure" ? sim?.restart() : sim?.nextOperation()}>{s.status === "failure" ? "RETRY OPERATION" : "NEXT OPERATION"}</button>}
    </div>}
    {resolved && recovering && <small>OBJECTIVE SECURED · OPTIONAL RECOVERY · {sim?.phase === "flying" && <button className="world-chip" onClick={() => sim.finishOperation()}>DEBRIEF</button>}</small>}
  </div>;
}

/**
 * The airframe's own condition, as the pilot has to fly it: an engine down on
 * one side, hydraulics that lag the stick, a fuel tank that is emptying itself.
 * Nothing is shown while every system is healthy — an always-on panel is noise.
 */
function Subsystems({ subs }: { subs: NonNullable<HudSnapshot["subsystems"]> }) {
  const engine = subs.engineL < 0.999 || subs.engineR < 0.999;
  const damaged = engine || subs.hydraulics < 0.999 || subs.avionics < 0.999 || subs.fuelLeak;
  if (!damaged) return null;
  return <div className="hud-subsystems">
    <strong>AIRFRAME DAMAGE</strong>
    {engine && <span className={subs.engineL < 0.999 && subs.engineR < 0.999 ? "warn" : undefined}>
      ENG L {Math.round(subs.engineL * 100)}% · R {Math.round(subs.engineR * 100)}%
    </span>}
    {subs.hydraulics < 0.999 && <span className="warn">HYDRAULICS {Math.round(subs.hydraulics * 100)}%</span>}
    {subs.avionics < 0.999 && <span className="warn">AVIONICS {Math.round(subs.avionics * 100)}%</span>}
    {subs.fuelLeak && <span className="warn">FUEL LEAK {Math.round(subs.fuelPct)}%</span>}
  </div>;
}

function Gauge({
  label, value, unit, big, warn,
}: { label: string; value: string | number; unit?: string; big?: boolean; warn?: boolean }) {
  return (
    <div className={"hud-gauge" + (big ? " big" : "") + (warn ? " warn" : "")}>
      <span className="hud-gauge-label">{label}</span>
      <span className="hud-gauge-value">
        {value}
        {unit ? <em>{unit}</em> : null}
      </span>
    </div>
  );
}

function ThrottleBar({ pct, ab, collective }: { pct: number; ab: number; collective: boolean }) {
  return (
    <div className="hud-throttle">
      <div className="hud-throttle-fill" style={{ width: `${pct}%` }} />
      {ab > 0.05 && <div className="hud-throttle-ab" style={{ width: `${Math.min(100, pct * 0.6)}%` }} />}
      <span>{collective ? "COLL" : "THR"} {pct}%{ab > 0.05 ? " AB" : ""}</span>
    </div>
  );
}

function Tag({ on, text, warn }: { on: boolean; text: string; warn?: boolean }) {
  return <span className={"hud-tag" + (on ? " on" : "") + (warn ? " warn" : "")}>{text}</span>;
}

function formatClock(hours: number): string {
  const h = Math.floor(((hours % 24) + 24) % 24);
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Minimap
// ---------------------------------------------------------------------------

/**
 * North-up tactical map: carriers, the airfield and the jet, drawn on a 2D
 * canvas. Positions come straight from the world definition, so the map always
 * agrees with the sim. Range is picked automatically from the spread of the
 * points of interest, which keeps the whole fleet on screen while zooming in
 * tightly on the jet.
 */
/**
 * A ship as the tactical map draws it: a hull with a bow, laid along its
 * heading. The glyph is drawn pointing "up" (0,-1) before the rotation, so
 * rotating by the heading swings the bow to where the vessel is actually
 * pointed — the same convention the player's own triangle at the centre
 * already used. Everything on this map is north-up; a marker that is not
 * rotated is a marker that lies.
 */
function drawHull(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  headingDeg: number,
  half: number,
  beam: number,
  colour: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((headingDeg * Math.PI) / 180);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, -half); // bow
  ctx.lineTo(beam, -half * 0.45);
  ctx.lineTo(beam, half * 0.85);
  ctx.lineTo(-beam, half * 0.85); // stern
  ctx.lineTo(-beam, -half * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// North-up compass: the arrow shows the aircraft nose, not its velocity.
function Compass({ heading }: { heading: number }) {
  const { degrees, label } = compassHeading(heading);
  return (
    <div className="hud-compass" aria-label={`Heading ${degrees} degrees ${label}`}>
      <svg viewBox="0 0 100 78" aria-hidden="true">
        <circle cx="50" cy="39" r="26" fill="none" stroke="currentColor" strokeOpacity=".42" />
        {[0,45,90,135,180,225,270,315].map(a => <path key={a} transform={`rotate(${a} 50 39)`} d="M50 13v5" stroke="currentColor" opacity=".7" />)}
        <g fill="currentColor" textAnchor="middle" fontSize="10">
          <text x="50" y="10" fontWeight="bold">N</text>
          <text x="84" y="43">E</text>
          <text x="50" y="76">S</text>
          <text x="16" y="43">W</text>
        </g>
        <g transform={`rotate(${degrees} 50 39)`}>
          <path d="M50 19L58 51L50 46L42 51Z" fill="#e4ffeb" stroke="#173b26" strokeWidth=".8" />
        </g>
      </svg>
      <div className="hud-compass-readout">{String(degrees).padStart(3,"0")}° <strong>{label}</strong></div>
    </div>
  );
}

function Minimap({ hud, big = false }: { hud: HudSnapshot; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The tactical view is the same drawing, scaled up: `side` is the panel size
  // in CSS pixels, and every coordinate below stays in the 176-unit space.
  const side = big ? Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.62) : 176;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const n = 176;
    // dpr carries the panel size as well as the display density: the drawing
    // below stays in 176 units and is simply rendered larger for the map view.
    const dpr = Math.min(window.devicePixelRatio, 2) * (side / n);
    cv.width = Math.round(n * dpr);
    cv.height = Math.round(n * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    // --- range: cover the furthest point of interest, with a little margin ---
    let maxR = 4000;
    // Away from the home box there is no fleet and no runway to plot.
    if (hud.homeWorld) {
      for (const m of hud.carrierMarkers) {
        maxR = Math.max(maxR, Math.hypot(m.x - hud.playerX, m.z - hud.playerZ));
      }
      maxR = Math.max(maxR, Math.hypot(hud.fieldX - hud.playerX, hud.fieldZ - hud.playerZ));
    }
    if (hud.dfCarrier) {
      maxR = Math.max(maxR, Math.hypot(hud.dfCarrier.x - hud.playerX, hud.dfCarrier.z - hud.playerZ));
    }
    const archive = big && hud.homeWorld && activeTerrainSource() === "procedural" ? flightHunt : null;
    if (archive) maxR = Math.max(maxR, Math.hypot(archive.x - hud.playerX, archive.z - hud.playerZ));
    const range = maxR * 1.15;
    const scale = (n / 2 - 10) / range;

    // Rotate world positions into the pilot's heading frame; labels stay upright.
    const point = (x: number, z: number) => {
      const p = headingUpPoint(x - hud.playerX, z - hud.playerZ, hud.playerHeadingDeg);
      return { x: n / 2 + p.x * scale, y: n / 2 + p.y * scale };
    };
    const relativeHeading = (heading: number) => heading - hud.playerHeadingDeg;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, n, n);

    // sea
    ctx.fillStyle = "rgba(6, 22, 34, 0.72)";
    ctx.fillRect(0, 0, n, n);

    // graticule
    ctx.strokeStyle = "rgba(120, 200, 255, 0.10)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (n / 4) * i;
      ctx.beginPath();
      ctx.moveTo(p, 0); ctx.lineTo(p, n);
      ctx.moveTo(0, p); ctx.lineTo(n, p);
      ctx.stroke();
    }

    // range rings at 1/3 and 2/3 of the covered range
    ctx.strokeStyle = "rgba(120, 255, 140, 0.16)";
    for (const f of [1 / 3, 2 / 3]) {
      ctx.beginPath();
      ctx.arc(n / 2, n / 2, (n / 2 - 10) * f, 0, Math.PI * 2);
      ctx.stroke();
    }

    // --- world extent box (the terrain mesh edge) ---
    const e = hud.homeWorld ? hud.worldExtent : 0;
    if (e > 0) {
    ctx.strokeStyle = "rgba(160, 200, 230, 0.22)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    [[-e, -e], [e, -e], [e, e], [-e, e]].forEach(([x, z], i) => {
      const p = point(x, z);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);
    }

    if (hud.homeWorld) {
    // --- airfield: a bar laid along the runway's real heading ---
    // It used to be a fixed east/west line regardless of where the runway
    // actually pointed, which is the one thing a navigation aid must not get
    // wrong. Its relative bearing must follow the heading-up map.
    ctx.strokeStyle = "rgba(255, 210, 80, 0.95)";
    ctx.lineWidth = 2;
    const { x: fx, y: fy } = point(hud.fieldX, hud.fieldZ);
    const rw = Math.max(8, Math.max(1100, hud.fieldLengthM) * scale);
    const fh = (relativeHeading(hud.fieldHeadingDeg) * Math.PI) / 180;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(fh);
    ctx.beginPath();
    ctx.moveTo(0, -rw / 2);
    ctx.lineTo(0, rw / 2);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "rgba(255, 210, 80, 0.95)";
    ctx.font = "9px ui-monospace, monospace";
    // Label off the north end of the bar, wherever that end happens to be.
    ctx.fillText("FIELD", fx + Math.sin(fh) * (rw / 2) + 5, fy - Math.cos(fh) * (rw / 2) + 3);

    // --- carriers ---
    ctx.font = "9px ui-monospace, monospace";
    for (const m of hud.carrierMarkers) {
      const { x, y } = point(m.x, m.z);
      if (x < -40 || x > n + 40 || y < -40 || y > n + 40) continue;
      drawHull(ctx, x, y, relativeHeading(m.headingDeg), Math.max(7, m.lengthM * scale), m.near ? 4.5 : 3.5,
        m.near ? "rgba(120, 255, 140, 1)" : "rgba(150, 200, 230, 0.85)");
      ctx.fillStyle = m.near ? "rgba(120, 255, 140, 1)" : "rgba(150, 200, 230, 0.8)";
      ctx.fillText(m.name, x + Math.max(7, m.lengthM * scale) + 5, y + 3);
    }
    }

    // --- wingmen (multiplayer): cyan chevrons with callsigns ---
    for (const m of hud.remotes) {
      const { x, y } = point(m.x, m.z);
      if (x < -20 || x > n + 20 || y < -20 || y > n + 20) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((relativeHeading(m.headingDeg) * Math.PI) / 180);
      ctx.fillStyle = hud.battle ? "rgba(255, 130, 100, 0.95)" : "rgba(79, 210, 255, 0.95)";
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(3.6, 3);
      ctx.lineTo(0, 1.4);
      ctx.lineTo(-3.6, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = hud.battle ? "rgba(255, 130, 100, 0.95)" : "rgba(150, 226, 255, 0.95)";
      ctx.font = "9px ui-monospace, monospace";
      ctx.fillText(m.name.toUpperCase(), x + 6, y + 3);
    }

    // --- bandits (dogfight mode): red dots ---
    ctx.fillStyle = "rgba(255, 91, 77, 0.95)";
    for (const m of hud.enemyMarkers) {
      const { x, y } = point(m.x, m.z);
      if (x < -10 || x > n + 10 || y < -10 || y > n + 10) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((relativeHeading(m.headingDeg) * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -4.5);
      ctx.lineTo(3, 3);
      ctx.lineTo(-3, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // --- hostile carrier: a red hull bar, grey once it is going down ---
    if (hud.dfCarrier) {
      const { x: hx, y: hy } = point(hud.dfCarrier.x, hud.dfCarrier.z);
      const dead = hud.dfCarrier.status === "sunk" || hud.dfCarrier.status === "sinking";
      ctx.strokeStyle = dead ? "rgba(150, 165, 175, 0.6)" : "rgba(255, 91, 77, 0.95)";
      ctx.lineWidth = 3;
      const cvHalf = Math.max(7, 140 * scale);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate((relativeHeading(hud.dfCarrier.headingDeg) * Math.PI) / 180);
      ctx.beginPath();
      ctx.moveTo(0, -cvHalf);
      ctx.lineTo(0, cvHalf);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = dead ? "rgba(150, 165, 175, 0.75)" : "rgba(255, 130, 110, 0.95)";
      ctx.font = "9px ui-monospace, monospace";        ctx.fillText("OPFOR CV", hx + 6, hy - 4);
    }

    // --- room pings: headed diamonds, the tactical tasking layer ---
    for (const p of hud.pings) {
      const { x, y } = point(p.x, p.z);
      if (x < -12 || x > n + 12 || y < -12 || y > n + 12) continue;
      const alpha = Math.max(0.15, 1 - p.age / 45);
      const colour = p.kind === "threat" ? "255,86,64" : p.kind === "target" ? "255,204,80" : "120,255,150";
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = `rgba(${colour},${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-3.4, -3.4, 6.8, 6.8);
      ctx.restore();
    }

    // Visible only on the expanded map, and only in the active archive sortie.
    if (archive) {
      const { x, y } = point(archive.x, archive.z);
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = "#bc74ff";
      ctx.fill();
      ctx.strokeStyle = "#f2deff";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // --- player: heading-up triangle at the centre ---
    ctx.save();
    ctx.translate(n / 2, n / 2);
    // The player stays facing up; all world markers rotate around it.
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // --- frame + compass tick ---
    ctx.strokeStyle = "rgba(120, 255, 140, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, n - 1, n - 1);
    ctx.fillStyle = "rgba(120, 255, 140, 0.8)";
    ctx.font = "9px ui-monospace, monospace";
    const north = headingUpPoint(0, -1, hud.playerHeadingDeg);
    ctx.fillText("N", n / 2 + north.x * (n / 2 - 9) - 3, n / 2 + north.y * (n / 2 - 9) + 3);
    ctx.fillText(`${Math.round(hud.playerHeadingDeg).toString().padStart(3, "0")}°`, n / 2 - 12, 23);
    ctx.fillText(`${(range / 1000).toFixed(0)}km`, 6, n - 6);
  }, [hud, big, side]);

  return (
    <div className={big ? "hud-map big" : "hud-map"}>
      <canvas
        ref={ref}
        className="hud-map-canvas"
        style={big ? { width: side, height: side } : undefined}
      />
      {/* The world seed, visible in flight: two wingmen can confirm at a glance
          that they are looking at the same islands. */}
      {big && <div className="hud-map-label">ROOM MAP</div>}
      {big && <div className="hud-map-label">[M] CLOSE · [ENTER] RADIO</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------

/**
 * Screen-space target designators, drawn from the sim's live snapshot at
 * frame rate (not tied to React renders): a bracket per bandit with range, a
 * diamond where the guns should lead, a hit marker when rounds connect, a red
 * pulse when we take hits, and a break warning when rounds are in the air.
 */
function TargetBoxes({ sim, gunCross }: { sim: Sim | null; gunCross: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const out = { x: 0, y: 0 };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = ref.current;
      if (!cv || !sim) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const hud = sim.snapshot;
      // The gun crosshair and the ordnance marks work in every mode (guns and
      // bombs are live on a cruise leg too), so they are drawn before the
      // dogfight-only symbology returns.
      if (gunCross) drawGunCrosshair(ctx, w, h, sim, hud);
      drawOrdnance(ctx, w, h, sim, hud);
      drawApproach(ctx, w, h, hud);
      const objective = hud.operation?.target;
      if (objective && hud.operation?.state.status !== "success" && hud.operation?.state.status !== "failure") {
        const view = sim.projectOffscreen(objective.x, objective.y, objective.z, out, 85);
        ctx.strokeStyle = "#ffd250"; ctx.fillStyle = "#ffd250"; ctx.lineWidth = 2;
        if (!view.inside) {
          const angle = Math.atan2(out.y - h / 2, out.x - w / 2);
          ctx.save(); ctx.translate(out.x, out.y); ctx.rotate(angle); ctx.beginPath();
          ctx.moveTo(12, 0); ctx.lineTo(-7, -6); ctx.lineTo(-7, 6); ctx.closePath(); ctx.fill(); ctx.restore();
        } else { ctx.strokeRect(out.x - 17, out.y - 17, 34, 34); }
        ctx.font = "600 11px ui-monospace, monospace";
        ctx.textAlign = out.x > w * .75 ? "right" : "left";
        ctx.fillText(`${objective.label} ${objective.km.toFixed(1)} KM`, out.x, out.y + 30); ctx.textAlign = "left";
      }
      // Room pings: a labelled diamond anyone in the flight can task from — a
      // spectator's threat call or a wingman's waypoint. They age out on their
      // own, fading as they go.
      for (const p of hud.pings) {
        const alpha = Math.max(0, 1 - p.age / 45);
        if (alpha <= 0.02) continue;
        sim.projectOffscreen(p.x, p.y + 20, p.z, out, 70);
        const colour = p.kind === "threat" ? "255,86,64" : p.kind === "target" ? "255,204,80" : "120,255,150";
        ctx.strokeStyle = `rgba(${colour},${(0.45 + 0.5 * alpha).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.save();
        ctx.translate(out.x, out.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeRect(-8, -8, 16, 16);
        ctx.restore();
        ctx.fillStyle = `rgba(${colour},${(0.55 + 0.4 * alpha).toFixed(2)})`;
        ctx.font = "600 11px ui-monospace, monospace";
        ctx.textAlign = out.x > w * 0.75 ? "right" : "left";
        ctx.fillText(`${p.label} · ${p.km.toFixed(1)} KM · ${p.from.toUpperCase()}`, out.x, out.y + 26);
        ctx.textAlign = "left";
      }

      if (!hud.dfActive) return;

      // taking hits: a soft red wash over the view
      if (hud.dfDamageT > 0) {
        ctx.fillStyle = `rgba(255, 44, 24, ${(hud.dfDamageT * 0.3).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }

      // The inbound-missile and guns calls are drawn above the canvas, in the
      // DOM, so a tall mission panel can never cover them.

      // the enemy boat: a bracket on the hull so it can be found and bombed
      const boat = hud.dfCarrier;
      if (boat && boat.status !== "sunk" && sim.projectPoint(boat.x, boat.y + 30, boat.z, out)) {
        const bx = out.x, by = out.y;
        if (bx > -80 && bx < w + 80 && by > -80 && by < h + 80) {
          const r = 18;
          ctx.strokeStyle = "rgba(255, 91, 77, 0.9)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx - r, by - r * 0.55); ctx.lineTo(bx - r, by - r); ctx.lineTo(bx - r * 0.55, by - r);
          ctx.moveTo(bx + r * 0.55, by - r); ctx.lineTo(bx + r, by - r); ctx.lineTo(bx + r, by - r * 0.55);
          ctx.moveTo(bx + r, by + r * 0.55); ctx.lineTo(bx + r, by + r); ctx.lineTo(bx + r * 0.55, by + r);
          ctx.moveTo(bx - r * 0.55, by + r); ctx.lineTo(bx - r, by + r); ctx.lineTo(bx - r, by + r * 0.55);
          ctx.stroke();
          ctx.fillStyle = "rgba(255, 150, 130, 0.95)";
          ctx.font = "10px ui-monospace, monospace";
          ctx.fillText(`${boat.name} ${boat.distKm.toFixed(1)}`, bx + r + 4, by + 3);
        }
      }

      for (const s of hud.dfSpots) {
        if (!sim.projectPoint(s.x, s.y, s.z, out)) continue;
        const tx = out.x, ty = out.y;
        if (tx < -60 || tx > w + 60 || ty < -60 || ty > h + 60) continue;
        const d = Math.max(s.km * 1000, 1);
        const r = Math.min(30, Math.max(9, 65000 / d + 8));
        const c = r * 0.45;
        ctx.strokeStyle = "rgba(255, 91, 77, 0.95)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx - r, ty - r + c); ctx.lineTo(tx - r, ty - r); ctx.lineTo(tx - r + c, ty - r);
        ctx.moveTo(tx + r - c, ty - r); ctx.lineTo(tx + r, ty - r); ctx.lineTo(tx + r, ty - r + c);
        ctx.moveTo(tx + r, ty + r - c); ctx.lineTo(tx + r, ty + r); ctx.lineTo(tx + r - c, ty + r);
        ctx.moveTo(tx - r + c, ty + r); ctx.lineTo(tx - r, ty + r); ctx.lineTo(tx - r, ty + r - c);
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 150, 130, 0.9)";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillText(`${s.label ? s.label + " · " : ""}${s.km.toFixed(1)} KM`, tx + r + 4, ty + 3);
        if (s.health !== undefined && s.health < 1) {
          ctx.fillStyle = "rgba(6,18,26,0.85)";
          ctx.fillRect(tx - 22, ty + r + 5, 44, 5);
          ctx.fillStyle = s.health <= 0.5 ? "#ffd250" : "#b7edff";
          ctx.fillRect(tx - 22, ty + r + 5, 44 * s.health, 5);
          ctx.fillText(`DMG ${Math.round((1 - s.health) * 100)}%`, tx + r + 4, ty + 17);
        }
      }

      const confirmation = hud.dfConfirmation;
      if (confirmation) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = `${confirmation.kind === "destroyed" ? 700 : 600} 15px ui-monospace, monospace`;
        const width = ctx.measureText(confirmation.text).width + 28;
        ctx.fillStyle = "rgba(6, 18, 26, 0.82)";
        ctx.fillRect(w / 2 - width / 2, h / 2 + 42, width, 29);
        ctx.fillStyle = confirmation.kind === "destroyed" ? "#ffd250" : "#f2ffff";
        ctx.fillText(confirmation.text, w / 2, h / 2 + 62);
        ctx.restore();
      }

      // our rounds connected
      if (hud.dfHitT > 0) {
        const cx = w / 2, cy = h / 2;
        ctx.strokeStyle = `rgba(255, 240, 200, ${Math.min(1, hud.dfHitT).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const [sx, sy] of HIT_TICKS) {
          ctx.moveTo(cx + sx * 6, cy + sy * 6);
          ctx.lineTo(cx + sx * 13, cy + sy * 13);
        }
        ctx.stroke();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sim, gunCross]);
  return <canvas ref={ref} className="hud-targets" />;
}

const HIT_TICKS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/** Scratch for the HUD projections (one HUD canvas draws at a time). */
const CUE_P = { x: 0, y: 0 };
const ORD_P = { x: 0, y: 0 };
const ARROW_P = { x: 0, y: 0 };

/**
 * Ordnance symbology for the chase/cockpit view: a diamond on every store still
 * in the air, a ring where the last one came off the rack, and a marked cross
 * where the last one went off. Without these a release is a shrug — the store is
 * small, dark and immediately behind the jet, and the fireball is out of frame.
 */
function drawOrdnance(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sim: Sim,
  hud: HudSnapshot,
): void {
  // --- the spots being bombed: one red outline per live target ---
  // The laser ring follows the cursor; these stay on the points that were
  // clicked, so a salvo reads as several targets instead of only the newest.
  if (!hud.pod) {
    for (const t of hud.dfBombTargets) {
      if (!sim.projectPoint(t.x, t.y + 2, t.z, ORD_P)) continue;
      const x = ORD_P.x;
      const y = ORD_P.y;
      if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue;
      const r = 8;
      ctx.strokeStyle = "rgba(255,77,60,0.9)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    }
  }

  // --- stores still falling ---
  let labelled = false;
  for (const b of hud.dfBombTracks) {
    if (!sim.projectPoint(b.x, b.y, b.z, ORD_P)) continue;
    const x = ORD_P.x;
    const y = ORD_P.y;
    if (x < -40 || x > w + 40 || y < -40 || y > h + 40) continue;
    const r = 6;
    ctx.strokeStyle = "rgba(255,210,80,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.stroke();
    if (!labelled) {
      labelled = true;
      ctx.fillStyle = "rgba(255,210,80,0.9)";
      ctx.font = "10px ui-monospace, monospace";
      ctx.fillText(`ORD ${b.km.toFixed(1)} KM`, x + r + 4, y + 3);
    }
  }

  // --- the rack the last store left: an expanding ring that fades ---
  const rel = hud.dfReleased;
  if (rel && rel.age < 3 && sim.projectPoint(rel.x, rel.y, rel.z, ORD_P)) {
    const f = 1 - rel.age / 3;
    ctx.strokeStyle = `rgba(255,235,170,${(f * 0.9).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ORD_P.x, ORD_P.y, 8 + rel.age * 24, 0, Math.PI * 2);
    ctx.stroke();
  }

  // --- and where the last weapon went off ---
  const land = hud.dfLanded;
  if (land && land.age < 9 && sim.projectPoint(land.x, land.y + 8, land.z, ORD_P)) {
    const f = Math.max(0, 1 - land.age / 9);
    const x = ORD_P.x;
    const y = ORD_P.y;
    if (x > -60 && x < w + 60 && y > -60 && y < h + 60) {
      const water = land.kind === "water";
      const col = water ? "150,220,255" : "255,150,80";
      const g = 9;
      ctx.strokeStyle = `rgba(${col},${(f * 0.95).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - g, y - g);
      ctx.lineTo(x + g, y + g);
      ctx.moveTo(x + g, y - g);
      ctx.lineTo(x - g, y + g);
      ctx.stroke();
      ctx.strokeRect(x - g - 3, y - g - 3, (g + 3) * 2, (g + 3) * 2);
      ctx.fillStyle = `rgba(${col},${(f * 0.9).toFixed(3)})`;
      ctx.font = "10px ui-monospace, monospace";
      ctx.fillText(water ? "SPLASH" : "IMPACT", x + g + 7, y + 3);
    }
  }
}

/**
 * Carrier approach guidance: the boat's simulated IFLOLS, drawn as a HUD
 * glideslope ladder. Green (or amber/red) says where the 4° path is relative
 * to the jet — fly the nose onto the ladder and you arrive over the wires at
 * a trappable height. Lineup ticks sit on the horizon line. It is opt-in: the
 * pilot switches it on with the cue key (a hint appears in the corner once the
 * boat is in range), so the yellow rungs stay off a cruise leg.
 */
function drawApproach(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  hud: HudSnapshot,
): void {
  const g = hud.glide;
  if (!g || hud.pod || !hud.glideCue) return;
  const rangeKm = g.rangeM / 1000;
  // The ladder grows with range, like the real optical glideslope: readable at
  // 3 km, still legible inside 500 m.
  const scale = Math.max(0.55, Math.min(2.1, 0.85 + rangeKm * 0.45));
  const cx = w / 2;
  const cy = h * 0.46; // just above centre: the ladder hangs below the nose
  const dev = g.deviationM; // + = we are above the path
  const unit = 34 * scale; // px per degree of deviation
  const pxPerM = unit / 125; // ~125 m of height error per degree at 3 km

  // --- the "meatball": the path itself, drawn as a stack of rungs ---
  // Rungs every ~30 m of path height from +3° to -3°, centred on where the
  // 4° line passes through the jet's position.
  const onSlope = Math.abs(dev) < 17;
  const slopeColor = onSlope
    ? "120,255,140"
    : dev > 0
      ? "255,210,80" // above the ball: expect a bolter, come down
      : "255,91,77"; // below the ball: ramp strike, get up
  ctx.strokeStyle = `rgba(${slopeColor},0.95)`;
  ctx.lineWidth = 3;
  const halfRun = 44 * scale;
  const runCount = 4;
  for (let i = -runCount; i <= runCount; i++) {
    if (i === 0) continue;
    const y = cy + i * unit * 0.55;
    if (y < h * 0.12 || y > h * 0.82) continue;
    ctx.beginPath();
    ctx.moveTo(cx - halfRun, y);
    ctx.lineTo(cx + halfRun, y);
    ctx.stroke();
  }
  // the datum bar — level with the horizon when exactly on the 4° path
  ctx.lineWidth = 4;
  ctx.strokeStyle = `rgba(${slopeColor},1)`;
  ctx.beginPath();
  ctx.moveTo(cx - halfRun * 1.25, cy - dev * pxPerM);
  ctx.lineTo(cx + halfRun * 1.25, cy - dev * pxPerM);
  ctx.stroke();

  // --- lineup: lateral ticks flanking centre, at the datum height ---
  const lineupY = cy - dev * pxPerM;
  const lx = THREE.MathUtils.clamp(g.lineupM * 1.6 * scale, -110 * scale, 110 * scale);
  const onLineup = Math.abs(g.lineupM) < 12;
  ctx.lineWidth = 3;
  ctx.strokeStyle = onLineup ? "rgba(120,255,140,0.95)" : "rgba(255,210,80,0.9)";
  ctx.beginPath();
  ctx.moveTo(cx + lx - 10, lineupY - 12 * scale);
  ctx.lineTo(cx + lx, lineupY);
  ctx.lineTo(cx + lx - 10, lineupY + 12 * scale);
  ctx.stroke();

  // --- the ball call ---
  ctx.fillStyle = `rgba(${slopeColor},0.95)`;
  ctx.font = "600 12px ui-monospace, monospace";
  ctx.textAlign = "center";
  const call =
    Math.abs(dev) < 10
      ? "BALL"
      : dev > 0
        ? `HIGH ${Math.round(dev)} M`
        : `LOW ${Math.round(-dev)} M`;
  ctx.fillText(call, cx, cy + unit * runCount * 0.55 + 26);
  // The speed call: the approach is flown on AoA, so the call is the AoA error
  // against the on-speed indexer (with the knots beside it, since that is the
  // number a pilot actually flies).
  const aoaErr = hud.aoaDeg - g.onSpeedAoaDeg;
  const speedErr = hud.speedKt - g.onSpeedKt;
  const speedCall =
    Math.abs(aoaErr) < 1.2
      ? `ON SPEED ${Math.round(g.onSpeedKt)} KT`
      : `${speedErr > 0 ? "FAST" : "SLOW"} ${Math.abs(Math.round(speedErr))} KT`;
  ctx.fillText(
    `CV ${g.lineupM >= 0 ? "R" : "L"} ${Math.abs(Math.round(g.lineupM))} M · ${rangeKm.toFixed(2)} KM · ${speedCall}`,
    cx,
    cy + unit * runCount * 0.55 + 42,
  );
  ctx.textAlign = "left";
}

/**
 * The gun crosshair: a pipper placed where our own rounds will actually be,
 * computed from the live ballistics rather than assumed to fly straight down
 * the bore (they drop and slow, so an un-led pipper misses low and long).
 *
 * The colour is the whole point: red when the burst would land on a bandit, a
 * strike target or the enemy carrier, amber when it would hit the ground or
 * the sea short of anything, green when the line of fire is clear.
 */
function drawGunCrosshair(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  sim: Sim,
  hud: HudSnapshot,
): void {
  // Nothing to shoot from the deck, and the pod draws its own gate.
  if (hud.onGround || hud.pod) return;
  const cue = sim.gunCue();
  if (!sim.projectPoint(cue.x, cue.y, cue.z, CUE_P)) return;
  const x = CUE_P.x;
  const y = CUE_P.y;
  if (x < -60 || x > w + 60 || y < -60 || y > h + 60) return;

  const locked = cue.hit === "bandit" || cue.hit === "ship" || cue.hit === "target";
  const color = locked ? "255,64,54" : cue.hit === "ground" ? "255,182,72" : "130,255,150";
  const alpha = cue.live ? 0.95 : 0.45;

  // --- the bullet ladder ---
  // Dots along where the rounds will actually fly, muzzle to solution point:
  // the trajectory is drawn before the trigger is squeezed. Faint at rest,
  // bright while firing — the answer to "where are my bullets going to go".
  const path = sim.gunPath();
  const hot = hud.gunFiring ? 1 : 0.45;
  for (let i = 1; i < path.n; i++) {
    const p = path.points[i];
    if (!sim.projectPoint(p.x, p.y, p.z, CUE_P)) continue;
    const px = CUE_P.x;
    const py = CUE_P.y;
    if (px < -40 || px > w + 40 || py < -40 || py > h + 40) continue;
    const f = i / path.n; // 0 near the muzzle -> 1 at the solution point
    const a = Math.max(0.08, alpha * hot * (0.6 - 0.42 * f));
    ctx.fillStyle = `rgba(${color},${a.toFixed(3)})`;
    ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
  }

  const r = locked ? 15 : 12;
  ctx.save();
  ctx.strokeStyle = `rgba(${color},${alpha})`;
  ctx.lineWidth = locked ? 2.4 : 1.6;
  // corner ticks, then the cross arms with a centre gap
  for (const [dx, dy] of HIT_TICKS) {
    ctx.beginPath();
    ctx.moveTo(x + dx * (r - 5), y + dy * (r - 5));
    ctx.lineTo(x + dx * r, y + dy * r);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - r * 1.6, y); ctx.lineTo(x - r * 0.55, y);
  ctx.moveTo(x + r * 0.55, y); ctx.lineTo(x + r * 1.6, y);
  ctx.moveTo(x, y - r * 1.6); ctx.lineTo(x, y - r * 0.55);
  ctx.moveTo(x, y + r * 0.55); ctx.lineTo(x, y + r * 1.6);
  ctx.stroke();
  ctx.fillStyle = `rgba(${color},${alpha})`;
  ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  if (locked) {
    // in the cone: a ring makes the "shoot now" state unmistakable
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.font = "10px ui-monospace, monospace";
  ctx.fillStyle = `rgba(${color},${cue.live ? 0.9 : 0.55})`;
  ctx.fillText(`${(cue.range / 1000).toFixed(1)} KM`, x + r * 2 + 5, y + 3);
  ctx.restore();

  // --- nearest-aggressor pointer ---
  // A small arrow orbits the sight and points at the closest bandit, so the
  // next fight can be found without hunting the screen. It parks on the frame
  // edge when the contact is outside the view (or behind the jet), leaving the
  // arrow pointing along the bearing rather than hiding the cue entirely.
  if (hud.dfActive && !hud.dfStrike && !hud.battle) {
    let closest: HudSnapshot["dfSpots"][number] | null = null;
    for (const s of hud.dfSpots) if (!closest || s.km < closest.km) closest = s;
    if (closest) {
      const view = sim.projectOffscreen(closest.x, closest.y, closest.z, ARROW_P, 20);
      const bearing = Math.atan2(ARROW_P.y - y, ARROW_P.x - x);
      const orbit = r * 2.35;
      ctx.save();
      ctx.translate(x + Math.cos(bearing) * orbit, y + Math.sin(bearing) * orbit);
      ctx.rotate(bearing);
      // Bright while the contact is in the frame; dimmed when it is a bearing
      // only, so the arrow never promises a target the pilot cannot see.
      ctx.fillStyle = view.front && view.inside ? "rgba(255,138,110,0.98)" : "rgba(255,138,110,0.6)";
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-5, -5.5);
      ctx.lineTo(-2.5, 0);
      ctx.lineTo(-5, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------------
// Target pod
// ---------------------------------------------------------------------------

/**
 * Target-pod view overlay: the wide sensor frame, a cursor-following
 * designation gate, and a marker on whatever the laser is currently painting.
 * Drawn from the live snapshot at frame rate, like the target designators.
 */
function TargetPod({ sim }: { sim: Sim | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: -1, y: -1 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  useEffect(() => {
    let raf = 0;
    const out = { x: 0, y: 0 };
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = ref.current;
      if (!cv) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      const rect = cv.getBoundingClientRect();
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // read the live snapshot: the pod overlay redraws every frame and does
      // not want a React re-render per designation change
      const hud = sim?.snapshot;
      if (!hud) return;

      // sensor frame: corner brackets, as a targeting pod presents its field
      ctx.strokeStyle = "rgba(120,255,140,0.75)";
      ctx.lineWidth = 2;
      const m = 34, arm = 34;
      ctx.beginPath();
      ctx.moveTo(m, m + arm); ctx.lineTo(m, m); ctx.lineTo(m + arm, m);
      ctx.moveTo(w - m - arm, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + arm);
      ctx.moveTo(w - m, h - m - arm); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m - arm, h - m);
      ctx.moveTo(m + arm, h - m); ctx.lineTo(m, h - m); ctx.lineTo(m, h - m - arm);
      ctx.stroke();

      // centre cross
      ctx.strokeStyle = "rgba(120,255,140,0.5)";
      ctx.beginPath();
      ctx.moveTo(w / 2 - 16, h / 2); ctx.lineTo(w / 2 - 5, h / 2);
      ctx.moveTo(w / 2 + 5, h / 2); ctx.lineTo(w / 2 + 16, h / 2);
      ctx.moveTo(w / 2, h / 2 - 16); ctx.lineTo(w / 2, h / 2 - 5);
      ctx.moveTo(w / 2, h / 2 + 5); ctx.lineTo(w / 2, h / 2 + 16);
      ctx.stroke();

      // designation gate under the cursor
      const px = pointer.current.x - rect.left;
      const py = pointer.current.y - rect.top;
      if (px >= 0 && px <= w && py >= 0 && py <= h) {
        const g = 26;
        ctx.strokeStyle = "rgba(255,210,80,0.9)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px - g, py - g + 9); ctx.lineTo(px - g, py - g); ctx.lineTo(px - g + 9, py - g);
        ctx.moveTo(px + g - 9, py - g); ctx.lineTo(px + g, py - g); ctx.lineTo(px + g, py - g + 9);
        ctx.moveTo(px + g, py + g - 9); ctx.lineTo(px + g, py + g); ctx.lineTo(px + g - 9, py + g);
        ctx.moveTo(px - g + 9, py + g); ctx.lineTo(px - g, py + g); ctx.lineTo(px - g, py + g - 9);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,210,80,0.95)";
        ctx.fillRect(px - 1, py - 1, 2, 2);
      }

      // weapons in the air. They cannot be seen by the sensor itself — the pod
      // head is forward of the racks, so a bomb off the rail sits behind the
      // sensor — so the pod draws the symbology instead: a gate on the weapon
      // while it is in view, and an edge marker pointing at it while it is not.
      const tracks = hud.dfBombTracks;
      let labeled = false;
      for (const b of tracks) {
        const info = sim?.projectOffscreen(b.x, b.y, b.z, out, 46);
        if (!info) continue;
        const r = info.inside ? 9 : 7;
        ctx.strokeStyle = info.inside ? "rgba(255,210,80,0.95)" : "rgba(255,210,80,0.6)";
        ctx.lineWidth = info.inside ? 2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(out.x, out.y - r);
        ctx.lineTo(out.x + r, out.y);
        ctx.lineTo(out.x, out.y + r);
        ctx.lineTo(out.x - r, out.y);
        ctx.closePath();
        ctx.stroke();
        if (info.inside && !labeled) {
          labeled = true;
          ctx.fillStyle = "rgba(255,210,80,0.95)";
          ctx.font = "10px ui-monospace, monospace";
          ctx.fillText(`BOMB ${b.km.toFixed(1)} KM`, out.x + r + 5, out.y + 3);
        }
      }

      // every clicked spot with a bomb on the way keeps its own red outline,
      // so a salvo of clicks reads as a set of targets, not just the last one
      for (const t of hud.dfBombTargets) {
        if (!sim || !sim.projectPoint(t.x, t.y + 2, t.z, out)) continue;
        if (out.x < 0 || out.x > w || out.y < 0 || out.y > h) continue;
        const r = 8;
        ctx.strokeStyle = "rgba(255,77,60,0.95)";
        ctx.lineWidth = 2;
        ctx.strokeRect(out.x - r, out.y - r, r * 2, r * 2);
      }

      // the laser spot itself, if it is inside the sensor's field of view
      const d = hud.dfDesignated;
      if (d && sim && sim.projectPoint(d.x, d.y + 2, d.z, out)) {
        const r = 11;
        ctx.strokeStyle = "rgba(255,91,77,0.95)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(out.x, out.y - r); ctx.lineTo(out.x + r, out.y);
        ctx.lineTo(out.x, out.y + r); ctx.lineTo(out.x - r, out.y);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = "rgba(255,140,110,0.95)";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillText(`LASER ${d.km.toFixed(1)} KM`, out.x + r + 5, out.y + 3);
      }

      // readouts
      ctx.fillStyle = "rgba(120,255,140,0.9)";
      ctx.font = "600 12px ui-monospace, monospace";
      ctx.fillText("TARGET POD", m, m - 10);
      ctx.fillStyle = "rgba(214,236,255,0.85)";
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText("DRAG TO SLEW · CLICK A SPOT TO DROP A BOMB", m, h - m + 22);
      ctx.fillText("[R] OR [C] TO LEAVE THE POD", m, h - m + 38);
      ctx.fillStyle = "rgba(255,210,80,0.9)";
      ctx.fillText(
        `BOMB ${hud.dfBombs}/${hud.dfBombsMax}` +
          (hud.dfBombsAway > 0 ? ` · ${hud.dfBombsAway} AWAY` : ""),
        w - m - 150,
        m - 10,
      );
      if (hud.dfMissilesMax > 0) {
        ctx.fillStyle = "rgba(255,140,110,0.9)";
        ctx.fillText(
          `MSL ${hud.dfMissiles}/${hud.dfMissilesMax} · [E]` +
            (hud.dfMissiles === 0 ? " — RAILS EMPTY" : ""),
          w - m - 150,
          m + 8,
        );
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [sim]);

  return <canvas ref={ref} className="hud-pod" />;
}

function PitchLadder({ hud }: { hud: HudSnapshot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Keep latest snapshot ref so RAF loop reads fresh HUD state without re-creating effect every frame.
  const hudRef = useRef(hud);
  hudRef.current = hud;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = ref.current;
      if (!cv) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const currentHud = hudRef.current;
      const cx = w / 2, cy = h / 2;
      const pxPerDeg = Math.min(7, h / 90);
      const roll = (currentHud.rollDeg * Math.PI) / 180;

      ctx.save();
      ctx.translate(cx, cy);
      // rollDeg is negative for a right bank (starboard wing down). The ladder
      // is world-fixed, so it must counter-rotate: banking right lifts the
      // ladder's right end up the same way the real horizon appears to.
      ctx.rotate(roll);

      ctx.strokeStyle = "rgba(120,255,140,0.9)";
      ctx.fillStyle = "rgba(120,255,140,0.9)";
      ctx.lineWidth = 1.5;
      ctx.font = "11px monospace";

      // horizon line
      const hy = currentHud.pitchDeg * pxPerDeg;
      ctx.beginPath();
      ctx.moveTo(-w * 0.32, hy);
      ctx.lineTo(-40, hy);
      ctx.moveTo(40, hy);
      ctx.lineTo(w * 0.32, hy);
      ctx.stroke();
      // hash marks below horizon
      for (let i = 1; i <= 3; i++) {
        const yy = hy + i * 10 * pxPerDeg;
        const half = 28 + i * 6;
        ctx.beginPath();
        ctx.moveTo(-half, yy);
        ctx.lineTo(half, yy);
        ctx.stroke();
      }
      // ladder lines above/below in 10 deg steps
      for (let d = -90; d <= 90; d += 10) {
        if (d === 0) continue;
        const yy = hy - d * pxPerDeg;
        if (Math.abs(yy) > h * 0.48) continue;
        const half = 34;
        ctx.beginPath();
        ctx.moveTo(-half, yy);
        ctx.lineTo(-8, yy);
        ctx.moveTo(8, yy);
        ctx.lineTo(half, yy);
        ctx.stroke();
        ctx.fillText(String(d), half + 6, yy + 4);
        ctx.fillText(String(d), -half - 22, yy + 4);
      }
      ctx.restore();

      // fixed waterline symbol
      ctx.strokeStyle = "rgba(255,220,80,0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 26, cy);
      ctx.lineTo(cx - 8, cy);
      ctx.lineTo(cx - 4, cy + 6);
      ctx.lineTo(cx + 4, cy + 6);
      ctx.lineTo(cx + 8, cy);
      ctx.lineTo(cx + 26, cy);
      ctx.stroke();
      // flight path marker (velocity vector, simplified)
      const fpa = Math.atan2(currentHud.vsFpm / 196.85, Math.max(currentHud.speedKt / 1.94384, 8)) * (180 / Math.PI);
      const fpy = cy - (currentHud.pitchDeg - fpa) * pxPerDeg;
      ctx.strokeStyle = "rgba(120,255,140,0.95)";
      ctx.beginPath();
      ctx.arc(cx, fpy, 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 12, fpy); ctx.lineTo(cx - 5, fpy);
      ctx.moveTo(cx + 5, fpy); ctx.lineTo(cx + 12, fpy);
      ctx.moveTo(cx, fpy - 8); ctx.lineTo(cx, fpy - 5);
      ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="hud-ladder" />;
}

// ---------------------------------------------------------------------------
// In-flight radio
// ---------------------------------------------------------------------------

/** The room radio log, re-read whenever a line arrives. */
function useChatLog(sim: Sim | null): readonly ChatMsg[] {
  const [log, setLog] = useState<readonly ChatMsg[]>([]);
  useEffect(() => {
    if (!sim) return;
    const sync = () => setLog(sim.chat.slice());
    sync();
    return sim.subscribeChat(sync);
  }, [sim]);
  return log;
}

/**
 * The radio, opened with Enter while flying. The box takes focus, and the input
 * layer leaves keys alone when they are aimed at a text field, so typing a line
 * does not fly the aircraft; Enter sends it, Escape closes the box instead of
 * pausing the sim.
 */
function RadioOverlay({ sim }: { sim: Sim | null }) {
  const log = useChatLog(sim);
  const [open, setOpen] = useState(false);
  const [line, setLine] = useState("");
  const box = useRef<HTMLInputElement>(null);
  const online = sim?.netSnapshot.status === "online";
  const [recent, setRecent] = useState(false);

  useEffect(() => {
    if (log.length === 0) return;
    setRecent(true);
    const timer = window.setTimeout(() => setRecent(false), 8000);
    return () => window.clearTimeout(timer);
  }, [log]);

  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Enter" || e.repeat || sim?.phase !== "flying" || sim.netSnapshot.status !== "online") return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.tagName === "BUTTON" || target.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(true);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [sim]);

  if (!open) return recent ? <div className="hud-radio" aria-live="polite">
    <div className="hud-radio-log">{log.slice(-3).map((m, i) => <div key={i} className="hud-radio-line"><b>{m.from.toUpperCase()}</b> {m.text}</div>)}</div>
  </div> : null;

  const send = () => {
    const text = line.trim();
    if (text) sim?.sendChat(text);
    setLine("");
    setOpen(false);
  };

  return (
    <div className="hud-radio">
      <div className="hud-radio-log">
        {log.length === 0 && <div className="hud-radio-empty">Radio silence — Enter sends to the flight.</div>}
        {log.slice(-6).map((m, i) => (
          <div key={`${i}-${m.from}`} className="hud-radio-line">
            <b>{m.from ? m.from.toUpperCase() : "??"}</b> {m.text}
          </div>
        ))}
      </div>
      <input
        ref={box}
        className="hud-radio-input"
        value={line}
        maxLength={160}
        autoComplete="off"
        placeholder={online ? "TRANSMIT TO THE FLIGHT — ENTER SENDS · ESC CLOSES" : "RADIO OFFLINE — SOLO FLIGHT"}
        onChange={(e) => setLine(e.target.value)}
        onKeyDown={(e) => {
          // Keep Enter and Escape away from the flight controls behind us.
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (e.code === "Enter") { e.preventDefault(); if (!e.repeat) send(); }
          else if (e.code === "Escape") { e.preventDefault(); setLine(""); setOpen(false); }
        }}
      />
    </div>
  );
}
