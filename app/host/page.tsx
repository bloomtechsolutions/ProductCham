"use client";
import { useEffect, useState } from "react";
import { Brand } from "@/components/Brand";
import { ArrowLeftIcon, DownloadIcon, ExpandIcon, ScreenIcon, ShrinkIcon } from "@/components/Icons";
import { Board, Stage } from "@/components/Stage";
import { ACTIVITY, EVENT } from "@/lib/types";
import { useFullscreen } from "@/lib/useFullscreen";
import { nextStep, readAuto, useHostGame, writeAuto } from "@/lib/useHostGame";

const KEY = "bmlpc:host";
type Session = { code: string; hostToken: string };

export default function HostPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pin, setPin] = useState("");
  const [seconds, setSeconds] = useState(30);
  const [bonus, setBonus] = useState(5);
  const [pinRequired, setPinRequired] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setSession(JSON.parse(raw));
    } catch {}
    setLoaded(true);
    fetch("/api/game").then((r) => r.json()).then((j) => setPinRequired(Boolean(j.pinRequired))).catch(() => {});
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/game", { method: "POST", body: JSON.stringify({ pin, seconds, bonus }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      const s = { code: j.code, hostToken: j.hostToken };
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
      setSession(s);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not create game");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    try { localStorage.removeItem(KEY); } catch {}
    setSession(null);
  };

  if (!loaded) return null;
  if (session) return <HostGame session={session} onReset={reset} />;

  return (
    <>
      <header className="topbar"><Brand /></header>
      <main className="wrap narrow">
        <form className="hero" onSubmit={create}>
          <div>
            <div className="eyebrow">{EVENT}</div>
            <h1>Host <span>{ACTIVITY}</span></h1>
          </div>
          <p className="muted" style={{ fontSize: "1.1rem", margin: 0 }}>
            Create a game, then open the presentation screen on the projector. Staff scan the QR code on their phones to register.
          </p>
          <div className="row" style={{ alignItems: "stretch" }}>
            <label className="field grow">
              <span>Seconds per question</span>
              <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
                {[20, 30, 45, 60, 90].map((s) => <option key={s} value={s}>{s} seconds</option>)}
              </select>
            </label>
            <label className="field grow">
              <span>Streak bonus <small>(3 in a row)</small></span>
              <input type="number" min={0} max={100} value={bonus} onChange={(e) => setBonus(Number(e.target.value))} />
            </label>
          </div>
          {pinRequired && (
            <label className="field">
              <span>Host PIN</span>
              <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoFocus />
            </label>
          )}
          {err && <div className="err">{err}</div>}
          <button className="btn lg" disabled={busy}>{busy ? "Creating…" : "Create game"}</button>
        </form>
      </main>
    </>
  );
}

function HostGame({ session, onReset }: { session: Session; onReset: () => void }) {
  const { code, hostToken } = session;
  const [auto, setAuto] = useState(true);
  useEffect(() => setAuto(readAuto()), []);
  const { data, error, remaining, untilNext, busy, act } = useHostGame(code, hostToken, auto);
  const fs = useFullscreen();
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const joinUrl = origin ? `${origin}/join?code=${code}` : "";
  const screenUrl = `/screen/${code}?k=${hostToken}`;

  if (error === "Game not found." || error === "Not authorised.") {
    return (
      <main className="wrap narrow stack" style={{ paddingTop: 48 }}>
        <div className="err">{error}</div>
        <button className="btn" onClick={onReset}>Start a new game</button>
      </main>
    );
  }
  if (!data) return <main className="wrap"><p className="muted">Loading…</p></main>;

  const step = nextStep(data);
  const primaryAction = data.phase === "lobby" ? "start" : "next";
  const canBack = (data.phase === "review" && data.reviewIndex > -1) || data.phase === "standings";

  const status =
    data.phase === "lobby" ? `Lobby — ${data.players.length} registered`
    : data.phase === "question" ? (data.closed
        ? `Q${data.qIndex + 1} closed · ${data.answered}/${data.players.length} answered`
        : `Q${data.qIndex + 1} of ${data.total} · ${Math.ceil(remaining)}s left · ${data.answered}/${data.players.length} answered`)
    : data.phase === "review" ? `Reviewing round ${data.round}`
    : data.phase === "standings" ? `Standings after round ${data.round}`
    : "Game finished";

  return (
    <>
      <header className="topbar">
        <Brand />
        <div className="meta">
          <span className="pill">Game {code}</span>
          <a className="btn sm ghost" href={screenUrl} target="_blank" rel="noopener">
            <ScreenIcon />Presentation screen
          </a>
          {fs.supported && (
            <button className="btn sm ghost" onClick={fs.toggle} title="Fullscreen (F)">
              {fs.isFull ? <ShrinkIcon /> : <ExpandIcon />}{fs.isFull ? "Exit" : "Fullscreen"}
            </button>
          )}
        </div>
      </header>

      {error && <div className="wrap"><div className="err">{error}</div></div>}
      <Stage data={data} joinUrl={joinUrl} remaining={remaining} untilNext={untilNext} docked />

      {(data.phase === "finished" || data.phase === "standings") && data.leaderboard && (
        <div className="wrap stack">
          <div className="card stack">
            <div className="row between">
              <h2>Full results</h2>
              <a className="btn sm ghost" href={`/api/game/${code}/export?host=${encodeURIComponent(hostToken)}`}>
                <DownloadIcon />Download CSV
              </a>
            </div>
            <span className="muted">Ranked by points (incl. streak bonus), then fastest total answer time on correct answers</span>
            <div className="table-scroll"><Board rows={data.leaderboard} full /></div>
          </div>
        </div>
      )}

      <div className="dock">
        <div className="row" style={{ gap: 14 }}>
          <span className="status">{status}</span>
          <label className="toggle" title="Close a question once everyone has answered, and move to the next question after 3 seconds">
            <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); writeAuto(e.target.checked); }} />
            Auto-advance
          </label>
        </div>
        <div className="row">
          {data.phase !== "finished" && data.phase !== "lobby" && (
            <button className="btn ghost" disabled={busy} onClick={() => confirm("End the game now and show final results?") && act("end")}>
              End game
            </button>
          )}
          {data.phase === "finished" && <button className="btn ghost" onClick={onReset}>Host a new game</button>}
          {canBack && (
            <button className="btn ghost" disabled={busy} onClick={() => act("prev")} title="Back (←)"><ArrowLeftIcon />Back</button>
          )}
          {step && (
            <button className="btn" disabled={busy || step.disabled} onClick={() => act(primaryAction)} title="Next (→ or Space)">{step.label}</button>
          )}
        </div>
      </div>
    </>
  );
}
