"use client";
import { QRCodeSVG } from "qrcode.react";
import { ACTIVITY, EVENT, LETTERS, catClass, roundBounds, secs, type HostState, type LeaderRow } from "@/lib/types";
import { BigTrophy, BoltIcon, CheckIcon, CrossIcon, FireIcon } from "./Icons";

/** Big-screen presentation of the game. Used by /screen (projector) and /host. */
export function Stage({ data, joinUrl, remaining, untilNext, docked = false }: {
  data: HostState; joinUrl: string; remaining: number; untilNext: number; docked?: boolean;
}) {
  return (
    <section className={`stage${docked ? " docked" : ""}`}>
      {data.phase === "lobby" && <Lobby data={data} joinUrl={joinUrl} />}
      {data.phase === "question" && <QuestionView data={data} remaining={remaining} untilNext={untilNext} />}
      {data.phase === "review" && data.overview && <Overview data={data} />}
      {data.phase === "review" && data.review && <Review data={data} />}
      {data.phase === "standings" && <Standings data={data} />}
      {data.phase === "finished" && <FinalView board={data.leaderboard ?? []} />}
    </section>
  );
}

const rules = (d: HostState) =>
  `${d.total} multiple-choice questions · ${d.rounds} rounds of ${d.roundSize} · ${d.questionSeconds}s each`;

function Lobby({ data, joinUrl }: { data: HostState; joinUrl: string }) {
  const shortUrl = joinUrl.replace(/^https?:\/\//, "").replace(/\?.*$/, "");
  return (
    <>
      <div className="stage-hero">
        <div className="eyebrow">{EVENT}</div>
        <h1>{ACTIVITY}</h1>
      </div>
      <div className="lobby">
        <div className="card qr-card">
          <div className="code-label">Scan to join</div>
          <div className="qr-box">{joinUrl && <QRCodeSVG value={joinUrl} size={512} marginSize={1} level="M" />}</div>
          <div className="muted join-url">or visit <b style={{ color: "var(--ink)" }}>{shortUrl}</b></div>
          <div className="code-label">Game code</div>
          <div className="code">{data.code}</div>
        </div>
        <div className="card players-card">
          <div className="row between" style={{ alignItems: "flex-end" }}>
            <div>
              <div className="code-label">Players registered</div>
              <div className="big-count">{data.players.length}</div>
            </div>
            <div className="waiting"><span className="pulse" />Waiting for the facilitator to start</div>
          </div>
          {data.players.length === 0 ? (
            <p className="muted" style={{ fontSize: "1.2rem" }}>Scan the QR code with your phone camera to register.</p>
          ) : (
            <div className="chips">{data.players.map((n) => <span className="chip" key={n}>{n}</span>)}</div>
          )}
          <div className="grow" />
          <div className="rules-grid">
            <div><b>{data.total}</b><span>questions, {data.rounds} rounds</span></div>
            <div><b>{data.questionSeconds}s</b><span>per question</span></div>
            <div><b>+{data.streakBonus}</b><span>bonus for {data.streakLength} correct in a row</span></div>
          </div>
          <div className="muted" style={{ fontWeight: 600 }}>
            Answers are revealed after every {data.roundSize} questions. Highest points wins; ties go to the fastest.
          </div>
        </div>
      </div>
    </>
  );
}

function Progress({ data, current }: { data: HostState; current: number }) {
  return (
    <div className="q-progress" aria-hidden="true">
      {Array.from({ length: data.total }, (_, i) => (
        <span key={i} className={`${i < current ? "done" : i === current ? "now" : ""}${i % data.roundSize === 0 && i ? " gap" : ""}`} />
      ))}
    </div>
  );
}

function QHead({ data, label, product, category, current }: {
  data: HostState; label: string; product?: string; category?: string; current: number;
}) {
  return (
    <div className="q-head">
      <span className={`pill ${catClass(category)}`}>
        <span className="dot" /><span style={{ color: "var(--ink)" }}>{product}</span>
      </span>
      <Progress data={data} current={current} />
      <span className="q-num">{label}</span>
    </div>
  );
}

function Ring({ remaining, total }: { remaining: number; total: number }) {
  const r = 52, c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, remaining / total));
  return (
    <div className={`ring${remaining <= 5 ? " low" : ""}`} role="timer" aria-label={`${Math.ceil(remaining)} seconds left`}>
      <svg viewBox="0 0 120 120">
        <circle className="track" cx="60" cy="60" r={r} />
        <circle className="bar" cx="60" cy="60" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <div className="num">{Math.ceil(remaining)}</div>
    </div>
  );
}

function QuestionView({ data, remaining, untilNext }: { data: HostState; remaining: number; untilNext: number }) {
  const q = data.question;
  if (!q) return null;
  const { end } = roundBounds(data.qIndex, data.roundSize, data.total);
  const roundDone = data.qIndex >= end;
  return (
    <>
      <QHead data={data} current={data.qIndex} product={q.product} category={q.category}
        label={`Round ${data.round} · Q${data.qIndex + 1} / ${data.total}`} />
      <div className="q-text">{q.text}</div>
      <div className="opts">
        {q.options.map((o, i) => (
          <div key={i} className={`opt opt-${i}`}><span className="letter">{LETTERS[i]}</span><span>{o}</span></div>
        ))}
      </div>
      <div className="q-foot">
        {data.closed ? (
          <div className="closed-band">
            <b>Time&apos;s up!</b>
            <span>
              {roundDone
                ? `Round ${data.round} complete — let's go through the answers.`
                : `Next question in ${Math.max(0, Math.ceil(untilNext))}…`}
            </span>
          </div>
        ) : (
          <Ring remaining={remaining} total={data.questionSeconds} />
        )}
        <div className="answered">
          <b>{data.answered}<span style={{ fontSize: "0.5em", color: "var(--muted)" }}> / {data.players.length}</span></b>
          <span>answered</span>
        </div>
      </div>
    </>
  );
}

function Overview({ data }: { data: HostState }) {
  const o = data.overview!;
  const n = Math.max(1, data.players.length);
  return (
    <>
      <div className="stage-hero">
        <div className="eyebrow">Round {data.round} of {data.rounds} complete</div>
        <h1 style={{ fontSize: "clamp(2rem, 5vw, 4.6rem)" }}>Let&apos;s review the answers</h1>
      </div>
      <div className="card stack">
        {o.rows.map((r) => {
          const pct = Math.round((r.correctCount / n) * 100);
          return (
            <div className="ov-row" key={r.qIndex}>
              <span className="ov-q">Q{r.qIndex + 1}</span>
              <span className="ov-prod">{r.product}</span>
              <div className="split-track"><div className="split-fill t" style={{ width: `${pct}%` }} /></div>
              <span className="ov-pct">{pct}%</span>
              <span className="muted ov-n">{r.correctCount}/{data.players.length} correct</span>
            </div>
          );
        })}
      </div>
      {o.bonuses.length > 0 && (
        <div className="card streak-card">
          <FireIcon className="fire" />
          <div>
            <b>Streak bonus earned this round (+{data.streakBonus} for {data.streakLength} in a row)</b>
            <div className="chips" style={{ marginTop: 10 }}>{o.bonuses.map((x) => <span className="chip hot" key={x}>{x}</span>)}</div>
          </div>
        </div>
      )}
    </>
  );
}

function Review({ data }: { data: HostState }) {
  const r = data.review!;
  const { start, end } = roundBounds(r.qIndex, data.roundSize, data.total);
  const answered = Math.max(1, r.counts.reduce((a, b) => a + b, 0));
  return (
    <>
      <QHead data={data} current={r.qIndex} product={r.product} category={r.category}
        label={`Round ${data.round} review · ${r.qIndex - start + 1} of ${end - start + 1}`} />
      <div className="q-text sm"><span className="qno">Q{r.qIndex + 1}.</span> {r.text}</div>
      <div className="rv-opts">
        {r.options.map((o, i) => {
          const L = LETTERS[i];
          const good = L === r.correct;
          return (
            <div key={L} className={`rv-opt${good ? " good" : ""}`}>
              <div className="rv-fill" style={{ width: `${(r.counts[i] / answered) * 100}%` }} />
              <span className="letter">{L}</span>
              <span className="rv-text">{o}</span>
              <span className="rv-count">{good && <CheckIcon className="rv-ic" />}{r.counts[i]}</span>
            </div>
          );
        })}
      </div>
      <div className="why-box"><b>Answer {r.correct}.</b> {r.explanation}</div>
      <div className="who-grid">
        <div className="card who good">
          <h3><CheckIcon className="h-ic" />Correct <span>{r.correctPlayers.length}</span></h3>
          <div className="chips">
            {r.correctPlayers.map((p) => (
              <span className={`chip${p.bonus ? " hot" : ""}`} key={p.name}>
                {p.bonus && <FireIcon className="fire sm" />}{p.name}
                <span className="muted">{secs(p.ms)}{p.bonus ? ` · +${data.streakBonus}` : ""}</span>
              </span>
            ))}
            {r.correctPlayers.length === 0 && <span className="muted">Nobody this time</span>}
          </div>
        </div>
        <div className="card who bad">
          <h3><CrossIcon className="h-ic" />Not correct <span>{r.wrongPlayers.length + r.noAnswer.length}</span></h3>
          <div className="chips">
            {r.wrongPlayers.map((p) => (
              <span className="chip" key={p.name}>{p.name}<span className="pick">{p.choice}</span></span>
            ))}
            {r.noAnswer.map((n) => (
              <span className="chip dim" key={n}>{n}<span className="pick">—</span></span>
            ))}
            {r.wrongPlayers.length + r.noAnswer.length === 0 && <span className="muted">Everyone got it right!</span>}
          </div>
        </div>
      </div>
    </>
  );
}

function Standings({ data }: { data: HostState }) {
  const rows = data.leaderboard ?? [];
  return (
    <>
      <div className="stage-hero">
        <div className="eyebrow">After round {data.round} of {data.rounds}</div>
        <h1 style={{ fontSize: "clamp(2rem, 5vw, 4.6rem)" }}>Leaderboard</h1>
      </div>
      <div className="card"><Board rows={rows.slice(0, 10)} /></div>
      {rows.length > 10 && <p className="muted center" style={{ margin: 0 }}>+ {rows.length - 10} more players</p>}
    </>
  );
}

export function Board({ rows, full = false }: { rows: LeaderRow[]; full?: boolean }) {
  return (
    <table className="board">
      <thead>
        <tr>
          <th>#</th><th>Name</th>
          {full && <th>Department</th>}
          <th className="num">Correct</th><th className="num">Bonus</th><th className="num">Points</th><th className="num hide-sm">Time</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td><span className={`rank-badge${r.rank <= 3 ? ` r${r.rank}` : ""}`}>{r.rank}</span></td>
            <td>
              {r.name}
              {r.streak >= 3 && <span className="tag"><FireIcon className="fire xs" />{r.streak} in a row</span>}
              {full && r.staffId && <div className="sub">{r.staffId}</div>}
            </td>
            {full && <td className="muted">{r.department ?? "—"}</td>}
            <td className="num">{r.correct}</td>
            <td className="num">{r.bonus ? `+${r.bonus}` : "—"}</td>
            <td className="num"><b>{r.points}</b></td>
            <td className="num muted hide-sm">{secs(r.timeMs)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FinalView({ board }: { board: LeaderRow[] }) {
  const [first, second, third] = board;
  const tie = first && second && first.points === second.points;
  return (
    <>
      <div className="winner">
        <div className="eyebrow">{EVENT} · {ACTIVITY}</div>
        <BigTrophy className="trophy" />
        {first ? (
          <>
            <div className="winner-name">{first.name}</div>
            <div className="muted" style={{ fontSize: "clamp(1rem, 1.6vw, 1.4rem)", fontWeight: 600 }}>
              {first.department ? `${first.department} · ` : ""}{first.points} points · {first.correct} correct
              {first.bonus ? ` · +${first.bonus} streak bonus` : ""}
            </div>
            {tie && <div className="tie-note"><BoltIcon className="bolt" />Tied on points — won on fastest total answer time</div>}
          </>
        ) : (
          <div className="winner-name">No players</div>
        )}
      </div>
      <div className="podium">
        {[{ p: second, c: "p2", n: 2 }, { p: first, c: "p1", n: 1 }, { p: third, c: "p3", n: 3 }].map(({ p, c, n }) => (
          <div className={`step ${c}`} key={c}>
            {p && <><div className="who-name">{p.name}</div><div className="stat">{p.points} pts · {secs(p.timeMs)}</div></>}
            <div className="block" style={{ visibility: p ? "visible" : "hidden" }}>{n}</div>
          </div>
        ))}
      </div>
      {board.length > 3 && (
        <div className="rest">
          {board.slice(3, 12).map((r) => (
            <span className="chip" key={r.id}>
              <span className="rank-badge">{r.rank}</span>{r.name}<span className="muted">{r.points} pts</span>
            </span>
          ))}
        </div>
      )}
    </>
  );
}
