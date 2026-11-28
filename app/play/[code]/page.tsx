"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/Brand";
import { BigTrophy, CheckIcon, CrossIcon, FireIcon } from "@/components/Icons";
import { useCountdown, usePoll } from "@/lib/usePoll";
import { LETTERS, catClass, type Letter, type PlayerState } from "@/lib/types";

type Creds = { playerId: string; token: string };

export default function PlayPage() {
  const { code } = useParams<{ code: string }>();
  const [creds, setCreds] = useState<Creds | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const p = sp.get("p"), t = sp.get("t");
    if (p && t) {
      setCreds({ playerId: p, token: t });
      try { localStorage.setItem(`bmlpc:${code}`, JSON.stringify({ playerId: p, token: t })); } catch {}
      window.history.replaceState(null, "", `/play/${code}`);
    } else {
      try {
        const raw = localStorage.getItem(`bmlpc:${code}`);
        if (raw) setCreds(JSON.parse(raw));
      } catch {}
    }
    setLoaded(true);
  }, [code]);

  if (!loaded) return null;
  if (!creds) {
    return (
      <>
        <header className="topbar"><Brand /></header>
        <main className="phone">
          <p>You haven&apos;t registered for this game on this phone yet.</p>
          <Link className="btn lg" href={`/join?code=${code}`}>Register for game {code}</Link>
        </main>
      </>
    );
  }
  return <Player code={code} creds={creds} />;
}

function Player({ code, creds }: { code: string; creds: Creds }) {
  const url = `/api/game/${code}?player=${encodeURIComponent(creds.playerId)}&t=${encodeURIComponent(creds.token)}`;
  const { data, error, offset, refresh } = usePoll<PlayerState>(url, 1200);
  const remaining = useCountdown(data?.phase === "question" ? data.endsAt : undefined, offset);
  const [picked, setPicked] = useState<{ q: number; choice: Letter } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const send = async (choice: Letter) => {
    if (!data) return;
    const q = data.qIndex;
    setPicked({ q, choice });
    setMsg(null);
    try {
      const res = await fetch(`/api/game/${code}/answer`, {
        method: "POST",
        body: JSON.stringify({ playerId: creds.playerId, token: creds.token, qIndex: q, choice }),
      });
      const j = await res.json();
      if (!res.ok) {
        setMsg(j.error);
        if (j.error !== "You already answered this question.") setPicked(null);
      }
    } catch {
      setMsg("Connection problem — tap your answer again.");
      setPicked(null);
    }
    refresh();
  };

  const header = (
    <header className="topbar">
      <Brand />
      {data?.me && <span className="pill">{data.me.name}</span>}
    </header>
  );

  if (!data) return <>{header}<main className="phone"><p className="muted">{error ?? "Connecting…"}</p></main></>;
  if (!data.me) {
    return (
      <>{header}
        <main className="phone">
          <p>We couldn&apos;t find your registration in this game.</p>
          <Link className="btn lg" href={`/join?code=${code}`}>Register again</Link>
        </main>
      </>
    );
  }

  const me = data.me;
  const pickedNow = picked && picked.q === data.qIndex ? picked.choice : null;
  const choice = me.choice ?? pickedNow;
  const open = data.phase === "question" && !data.closed && remaining > 0;
  const q = data.question;

  return (
    <>
      {header}
      <main className="phone">
        {error && <div className="err">{error}</div>}

        {data.phase === "lobby" && (
          <div className="stack" style={{ marginTop: "4vh" }}>
            <div className="result none">
              <CheckIcon className="v-ic" />
              <div className="big" style={{ marginTop: 8 }}>You&apos;re registered!</div>
              <p className="muted" style={{ margin: "8px 0 0" }}>Watch the main screen. The facilitator will start soon.</p>
            </div>
            <div className="card stack" style={{ gap: 10 }}>
              <b>How it works</b>
              <div className="rule"><i>1</i><span>{data.total} multiple-choice questions, {data.questionSeconds}s each. Tap A, B, C or D.</span></div>
              <div className="rule"><i>2</i><span>After every {data.roundSize} questions the facilitator goes through the answers.</span></div>
              <div className="rule"><i>3</i><span><b>{data.streakLength} correct in a row = +{data.streakBonus} bonus points.</b></span></div>
              <div className="rule"><i>4</i><span>Highest points wins. Ties go to the fastest.</span></div>
            </div>
          </div>
        )}

        {data.phase === "question" && q && (
          <>
            <div className="row between">
              <span className={`pill ${catClass(q.category)}`}><span className="dot" /><span style={{ color: "var(--ink)" }}>{q.product}</span></span>
              <span className="pill">Q{data.qIndex + 1}/{data.total}{open ? ` · ${Math.ceil(remaining)}s` : ""}</span>
            </div>
            <div className="timer-bar"><div style={{ width: `${(remaining / data.questionSeconds) * 100}%` }} /></div>
            <div className="p-question">{q.text}</div>
            <div className="p-opts">
              {q.options.map((o, i) => {
                const L = LETTERS[i];
                return (
                  <button key={L} className={`p-opt opt-${i}${choice === L ? " picked" : ""}`}
                    disabled={!open || choice != null} onClick={() => send(L)}>
                    <span className="letter">{L}</span><span>{o}</span>
                  </button>
                );
              })}
            </div>
            <div className="result none slim">
              {choice ? (
                <><div className="big">Locked in: {choice}</div><div className="muted">Answers are revealed after question {Math.min(data.total, data.round * data.roundSize)}.</div></>
              ) : open ? (
                <div className="muted">Tap your answer — you can&apos;t change it.</div>
              ) : (
                <div className="big">Time&apos;s up</div>
              )}
            </div>
            {msg && <div className="err">{msg}</div>}
          </>
        )}

        {data.phase === "review" && (
          me.reviewed ? (
            <>
              <div className={`result ${me.reviewed.choice == null ? "none" : me.reviewed.isCorrect ? "good" : "bad"}`}>
                {me.reviewed.choice != null && (me.reviewed.isCorrect ? <CheckIcon className="v-ic" /> : <CrossIcon className="v-ic" />)}
                <div className="eyebrow" style={{ color: "inherit", opacity: 0.85 }}>Question {data.qIndex - (data.qIndex % data.roundSize) + data.reviewIndex + 1}</div>
                <div className="big">{me.reviewed.choice == null ? "No answer" : me.reviewed.isCorrect ? `Correct! +${me.reviewed.points}` : "Not quite"}</div>
                <div style={{ marginTop: 6 }}>
                  {me.reviewed.choice && !me.reviewed.isCorrect && <>You picked <b>{me.reviewed.choice}</b> · </>}
                  The answer is <b>{me.reviewed.correct}</b>
                </div>
                {me.reviewed.bonus > 0 && (
                  <div className="bonus-pop"><FireIcon className="fire" />Streak bonus +{me.reviewed.bonus}</div>
                )}
              </div>
              <Scores me={me} />
            </>
          ) : (
            <>
              <div className="result none">
                <div className="big">Round {data.round} review</div>
                <p className="muted" style={{ margin: "8px 0 0" }}>Watch the screen — the facilitator is going through each answer.</p>
              </div>
              <Scores me={me} />
            </>
          )
        )}

        {data.phase === "standings" && (
          <>
            <div className="card stack center" style={{ alignItems: "center" }}>
              <div className="eyebrow">After round {data.round} of {data.rounds}</div>
              {me.rank && <div className="winner-name" style={{ fontSize: "4rem" }}>#{me.rank}</div>}
              <div className="muted">of {me.of} players</div>
            </div>
            <Scores me={me} />
            <p className="muted center" style={{ margin: 0 }}>Round {data.round + 1} starts soon.</p>
          </>
        )}

        {data.phase === "finished" && (
          <>
            <div className="card stack center" style={{ alignItems: "center" }}>
              {me.rank === 1 && <BigTrophy className="trophy" />}
              <div className="eyebrow">{me.rank === 1 ? "You are the Product Champion!" : "Final result"}</div>
              {me.rank && <div className="winner-name" style={{ fontSize: "4rem" }}>#{me.rank}</div>}
              <div className="muted">of {me.of} players</div>
            </div>
            <Scores me={me} />
            {data.top && (
              <div className="card stack">
                <b>Top 3</b>
                {data.top.map((r) => (
                  <div key={r.id} className="row between">
                    <span className="row" style={{ gap: 10 }}><span className={`rank-badge r${r.rank}`}>{r.rank}</span>{r.name}</span>
                    <span className="muted">{r.points} pts</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}

function Scores({ me }: { me: NonNullable<PlayerState["me"]> }) {
  return (
    <div className="score-strip three">
      <div className="card"><span className="muted">Points</span><b>{me.points}</b></div>
      <div className="card"><span className="muted">Correct</span><b>{me.correct}</b></div>
      <div className="card"><span className="muted">Streak</span><b>{me.streak >= 1 && <FireIcon className="fire xs" />}{me.streak}</b></div>
    </div>
  );
}
