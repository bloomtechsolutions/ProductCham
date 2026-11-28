import { randomBytes, randomInt } from "crypto";
import { Prisma, type Game, type Question } from "@prisma/client";
import { db } from "./db";
import { HttpError } from "./http";
import { rankPlayers, scorePlayers, type AnswerLite, type PlayerLite } from "./scoring";
import bank from "@/prisma/questions.json";
import {
  LETTERS, roundBounds,
  type HostState, type Letter, type MeState, type OverviewRow, type PlayerState, type PublicState, type ReviewData,
} from "./types";

const token = () => randomBytes(18).toString("base64url");
const GRACE_MS = 750; // network allowance after the timer hits zero

// ---------- Questions (cached per instance; a game's questions never change) ----------
const qCache = new Map<string, Question[]>();
async function gameQuestions(game: Game): Promise<Question[]> {
  const hit = qCache.get(game.id);
  if (hit) return hit;
  const rows = await db.question.findMany({ where: { id: { in: game.questionIds } } });
  const byId = new Map(rows.map((q) => [q.id, q]));
  const list = game.questionIds.map((id) => byId.get(id)!).filter(Boolean);
  qCache.set(game.id, list);
  return list;
}

/** First run on an empty database: load the bundled question bank. */
async function ensureQuestions() {
  if ((await db.question.count()) > 0) return;
  await db.question.createMany({
    data: bank.map((q) => ({
      number: q.number, category: q.category, product: q.product, text: q.text, options: q.options,
      correct: q.correct, explanation: q.explanation, points: q.points, source: q.source,
    })),
    skipDuplicates: true,
  });
}

async function findGame(code: string) {
  if (!/^\d{6}$/.test(code)) throw new HttpError(404, "Game not found.");
  const game = await db.game.findUnique({ where: { code } });
  if (!game) throw new HttpError(404, "Game not found.");
  return game;
}

// ---------- Create / join ----------
export function pinRequired() {
  return Boolean(process.env.HOST_PIN);
}

export async function createGame(opts: { pin?: string; seconds?: number; bonus?: number }) {
  if (process.env.HOST_PIN && opts.pin !== process.env.HOST_PIN) throw new HttpError(401, "Incorrect host PIN.");
  await ensureQuestions();
  const perGame = Number(process.env.QUESTIONS_PER_GAME) || 15;
  const questions = await db.question.findMany({ where: { active: true }, orderBy: { number: "asc" }, take: perGame });
  if (questions.length === 0) throw new HttpError(400, "There are no active questions.");
  const seconds = Math.min(120, Math.max(10, Math.round(Number(opts.seconds) || 30)));
  const bonus = Math.min(100, Math.max(0, Math.round(Number(opts.bonus ?? 5))));

  for (let i = 0; i < 5; i++) {
    const code = String(randomInt(100000, 1000000));
    try {
      const g = await db.game.create({
        data: { code, hostToken: token(), questionIds: questions.map((q) => q.id), questionSeconds: seconds, streakBonus: bonus },
      });
      return { code: g.code, hostToken: g.hostToken };
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
  }
  throw new HttpError(500, "Could not create a game code. Please try again.");
}

export async function joinGame(code: string, input: { name?: string; staffId?: string; department?: string }) {
  const game = await findGame(code);
  const name = String(input.name ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  const staffId = String(input.staffId ?? "").trim().toUpperCase().slice(0, 20);
  const department = String(input.department ?? "").trim().slice(0, 60) || null;
  if (!name) throw new HttpError(400, "Please enter your name.");
  if (!staffId) throw new HttpError(400, "Please enter your staff ID.");

  // Same staff ID re-joining (new phone, cleared browser) gets their existing seat back.
  const existing = await db.player.findUnique({ where: { gameId_staffId: { gameId: game.id, staffId } } });
  if (existing) {
    if (existing.name.toLowerCase() !== name.toLowerCase()) {
      throw new HttpError(409, "That staff ID is already registered under a different name.");
    }
    return { playerId: existing.id, token: existing.token, name: existing.name };
  }
  if (game.phase === "finished") throw new HttpError(400, "This game has finished.");
  const p = await db.player.create({ data: { gameId: game.id, name, staffId, department, token: token() } });
  return { playerId: p.id, token: p.token, name: p.name };
}

// ---------- Answer ----------
export async function submitAnswer(code: string, b: { playerId?: string; token?: string; qIndex?: number; choice?: string }) {
  const [game, player] = await Promise.all([
    findGame(code),
    typeof b.playerId === "string" ? db.player.findUnique({ where: { id: b.playerId } }) : null,
  ]);
  if (!player || player.gameId !== game.id || player.token !== b.token) throw new HttpError(401, "Not authorised.");
  if (!LETTERS.includes(b.choice as Letter)) throw new HttpError(400, "Pick A, B, C or D.");
  const now = Date.now();
  if (game.phase !== "question" || game.qIndex !== b.qIndex || !game.startedAt || !game.endsAt) {
    throw new HttpError(409, "This question is closed.");
  }
  if (now > game.endsAt.getTime() + GRACE_MS) throw new HttpError(409, "Time's up.");
  const q = (await gameQuestions(game))[game.qIndex];
  const ms = Math.max(0, Math.min(now - game.startedAt.getTime(), game.questionSeconds * 1000));
  try {
    await db.answer.create({
      data: { gameId: game.id, playerId: player.id, qIndex: game.qIndex, questionId: q.id, choice: b.choice!, correct: b.choice === q.correct, ms },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new HttpError(409, "You already answered this question.");
    }
    throw e;
  }
  return { ok: true, ms };
}

// ---------- Host controls ----------
type Expect = { phase?: string; qIndex?: number; reviewIndex?: number };

export async function control(code: string, hostToken: string, action: string, expect: Expect = {}) {
  const game = await findGame(code);
  if (game.hostToken !== hostToken) throw new HttpError(401, "Not authorised.");
  const total = game.questionIds.length;
  const now = new Date();
  const openQuestion = (q: number) => ({
    phase: "question" as const, qIndex: q, reviewIndex: -1,
    startedAt: now, endsAt: new Date(now.getTime() + game.questionSeconds * 1000),
  });
  const { start, end } = roundBounds(game.qIndex, game.roundSize, total);
  const closed = game.phase === "question" && game.endsAt != null && now >= game.endsAt;

  let data: Prisma.GameUpdateInput | null = null;
  switch (action) {
    case "start":
      if (game.phase === "lobby") {
        if ((await db.player.count({ where: { gameId: game.id } })) === 0) throw new HttpError(400, "Wait for at least one player.");
        data = openQuestion(0);
      }
      break;
    case "close": // stop the timer now (everyone answered, or the facilitator closes early)
      if (game.phase === "question" && !closed) data = { endsAt: now };
      break;
    case "next":
      if (game.phase === "question") {
        if (!closed) data = { endsAt: now };
        else if (game.qIndex >= end) data = { phase: "review", reviewIndex: -1 };
        else data = openQuestion(game.qIndex + 1);
      } else if (game.phase === "review") {
        if (game.reviewIndex < end - start) data = { reviewIndex: game.reviewIndex + 1 };
        else data = { phase: end >= total - 1 ? "finished" : "standings" };
      } else if (game.phase === "standings") {
        data = openQuestion(game.qIndex + 1);
      }
      break;
    case "prev":
      if (game.phase === "review" && game.reviewIndex > -1) data = { reviewIndex: game.reviewIndex - 1 };
      else if (game.phase === "standings") data = { phase: "review", reviewIndex: end - start };
      break;
    case "end":
      if (game.phase !== "finished") data = { phase: "finished", ...(game.phase === "question" && !closed ? { endsAt: now } : {}) };
      break;
    default:
      throw new HttpError(400, "Unknown action.");
  }
  const stale =
    (expect.phase != null && expect.phase !== game.phase) ||
    (expect.qIndex != null && expect.qIndex !== game.qIndex) ||
    (expect.reviewIndex != null && expect.reviewIndex !== game.reviewIndex);
  if (!data || stale) return { changed: false };

  // Only apply if the game is still in the state the facilitator was looking at,
  // so a double-click (or the host page and screen both auto-advancing) moves one step.
  const res = await db.game.updateMany({
    where: { id: game.id, phase: game.phase, qIndex: game.qIndex, reviewIndex: game.reviewIndex },
    data: data as Prisma.GameUpdateManyMutationInput,
  });
  return { changed: res.count > 0 };
}

// ---------- State ----------
function publicState(game: Game, questions: Question[], playerCount: number): PublicState {
  const now = Date.now();
  const total = questions.length;
  const closed = game.phase === "question" && game.endsAt != null && now >= game.endsAt.getTime();
  const q = game.phase === "question" ? questions[game.qIndex] : null;
  return {
    code: game.code,
    phase: game.phase,
    qIndex: game.qIndex,
    total,
    roundSize: game.roundSize,
    round: Math.floor(Math.max(0, game.qIndex) / game.roundSize) + 1,
    rounds: Math.ceil(total / game.roundSize),
    reviewIndex: game.reviewIndex,
    questionSeconds: game.questionSeconds,
    streakLength: game.streakLength,
    streakBonus: game.streakBonus,
    endsAt: game.endsAt?.getTime() ?? 0,
    serverNow: now,
    closed,
    question: q ? { number: q.number, category: q.category, product: q.product, text: q.text, options: q.options } : null,
    playerCount,
  };
}

/** Number of questions that count towards the leaderboard right now. */
function scoredUpTo(game: Game, total: number) {
  if (game.phase === "standings") return game.qIndex + 1;
  if (game.phase === "finished") return Math.min(total, game.qIndex + 1);
  return 0;
}

// Review / standings / finished data doesn't change between polls, so cache it briefly per instance.
const snapCache = new Map<string, { at: number; players: PlayerLite[]; answers: (AnswerLite & { choice: string })[] }>();
async function snapshot(game: Game) {
  const key = `${game.id}:${game.phase}:${game.qIndex}`;
  const hit = snapCache.get(key);
  if (hit && Date.now() - hit.at < 3000) return hit;
  const [players, answers] = await Promise.all([
    db.player.findMany({ where: { gameId: game.id }, select: { id: true, name: true, staffId: true, department: true }, orderBy: { joinedAt: "asc" } }),
    db.answer.findMany({ where: { gameId: game.id }, select: { playerId: true, qIndex: true, correct: true, ms: true, choice: true } }),
  ]);
  const snap = { at: Date.now(), players, answers };
  snapCache.set(key, snap);
  if (snapCache.size > 200) snapCache.delete(snapCache.keys().next().value!);
  return snap;
}

export async function hostState(code: string, hostToken: string | null): Promise<HostState> {
  const game = await findGame(code);
  if (!hostToken || game.hostToken !== hostToken) throw new HttpError(401, "Not authorised.");
  const questions = await gameQuestions(game);
  const total = questions.length;
  const live = game.phase === "lobby" || game.phase === "question";

  const [players, answers] = live
    ? await Promise.all([
        db.player.findMany({ where: { gameId: game.id }, select: { id: true, name: true, staffId: true, department: true }, orderBy: { joinedAt: "asc" } }),
        game.phase === "question" ? db.answer.count({ where: { gameId: game.id, qIndex: game.qIndex } }) : Promise.resolve(0),
      ])
    : await snapshot(game).then((s) => [s.players, s.answers] as const);

  const state: HostState = {
    ...publicState(game, questions, players.length),
    players: players.map((p) => p.name),
    answered: typeof answers === "number" ? answers : 0,
    overview: null, review: null, leaderboard: null,
  };
  if (live || typeof answers === "number") return state;

  const points = questions.map((q) => q.points);
  const { start, end } = roundBounds(game.qIndex, game.roundSize, total);
  const scores = scorePlayers(players, answers, points, end + 1, game.streakLength, game.streakBonus);

  if (game.phase === "review" && game.reviewIndex === -1) {
    const rows: OverviewRow[] = [];
    for (let i = start; i <= end; i++) {
      const forQ = answers.filter((a) => a.qIndex === i);
      rows.push({
        qIndex: i, number: questions[i].number, product: questions[i].product, correct: questions[i].correct as Letter,
        correctCount: forQ.filter((a) => a.correct).length, answered: forQ.length,
      });
    }
    const bonuses = players.filter((p) => [...scores.get(p.id)!.bonusAt].some((q) => q >= start && q <= end)).map((p) => p.name);
    state.overview = { rows, bonuses };
  }

  if (game.phase === "review" && game.reviewIndex >= 0) {
    const qi = start + game.reviewIndex;
    const q = questions[qi];
    const forQ = new Map(answers.filter((a) => a.qIndex === qi).map((a) => [a.playerId, a]));
    const counts = LETTERS.map((l) => [...forQ.values()].filter((a) => a.choice === l).length);
    const review: ReviewData = {
      qIndex: qi, number: q.number, category: q.category, product: q.product, text: q.text, options: q.options,
      correct: q.correct as Letter, explanation: q.explanation, points: q.points, counts,
      correctPlayers: [], wrongPlayers: [], noAnswer: [],
    };
    for (const p of players) {
      const a = forQ.get(p.id);
      if (!a) review.noAnswer.push(p.name);
      else if (a.correct) review.correctPlayers.push({ name: p.name, ms: a.ms, bonus: scores.get(p.id)!.bonusAt.has(qi) });
      else review.wrongPlayers.push({ name: p.name, choice: a.choice as Letter });
    }
    review.correctPlayers.sort((a, b) => a.ms - b.ms);
    state.review = review;
  }

  if (game.phase === "standings" || game.phase === "finished") {
    const upTo = scoredUpTo(game, total);
    state.leaderboard = rankPlayers(players, scorePlayers(players, answers, points, upTo, game.streakLength, game.streakBonus));
  }
  return state;
}

export async function playerState(code: string, playerId: string | null, playerToken: string | null): Promise<PlayerState> {
  const game = await findGame(code);
  const [questions, player, playerCount, current] = await Promise.all([
    gameQuestions(game),
    playerId ? db.player.findUnique({ where: { id: playerId } }) : null,
    db.player.count({ where: { gameId: game.id } }),
    // The player's answer to the open question, fetched up front to save a round trip.
    game.phase === "question" && playerId
      ? db.answer.findUnique({ where: { playerId_qIndex: { playerId, qIndex: game.qIndex } }, select: { choice: true } })
      : null,
  ]);
  const total = questions.length;
  const valid = player && player.gameId === game.id && player.token === playerToken;
  const state: PlayerState = { ...publicState(game, questions, playerCount), me: null, top: null };
  if (!valid) return state;

  const me: MeState = { name: player.name, choice: null, reviewed: null, points: 0, correct: 0, bonus: 0, streak: 0, rank: null, of: playerCount };
  state.me = me;

  if (game.phase === "question") {
    me.choice = (current?.choice as Letter) ?? null;
    return state;
  }
  if (game.phase === "lobby") return state;

  const points = questions.map((q) => q.points);
  const { start } = roundBounds(game.qIndex, game.roundSize, total);

  if (game.phase === "review") {
    // Only this player's answers are needed for their own score and streak.
    const mine = await db.answer.findMany({ where: { playerId: player.id }, select: { playerId: true, qIndex: true, correct: true, ms: true, choice: true } });
    const lite = [{ id: player.id, name: player.name, staffId: player.staffId, department: player.department }];
    const upTo = game.reviewIndex >= 0 ? start + game.reviewIndex + 1 : start;
    const s = scorePlayers(lite, mine, points, upTo, game.streakLength, game.streakBonus).get(player.id)!;
    Object.assign(me, { points: s.points, correct: s.correct, bonus: s.bonus, streak: s.streak });
    if (game.reviewIndex >= 0) {
      const qi = start + game.reviewIndex;
      const a = mine.find((x) => x.qIndex === qi);
      me.reviewed = {
        number: questions[qi].number, choice: (a?.choice as Letter) ?? null, correct: questions[qi].correct as Letter,
        isCorrect: Boolean(a?.correct), points: a?.correct ? questions[qi].points : 0, bonus: s.bonusAt.has(qi) ? game.streakBonus : 0,
      };
    }
    return state;
  }

  // standings / finished: full ranking
  const snap = await snapshot(game);
  const upTo = scoredUpTo(game, total);
  const board = rankPlayers(snap.players, scorePlayers(snap.players, snap.answers, points, upTo, game.streakLength, game.streakBonus));
  const row = board.find((r) => r.id === player.id);
  if (row) Object.assign(me, { points: row.points, correct: row.correct, bonus: row.bonus, streak: row.streak, rank: row.rank });
  state.top = board.slice(0, 3).map(({ staffId: _s, department: _d, ...r }) => r);
  return state;
}

// ---------- Export ----------
export async function exportCsv(code: string, hostToken: string | null) {
  const game = await findGame(code);
  if (!hostToken || game.hostToken !== hostToken) throw new HttpError(401, "Not authorised.");
  const questions = await gameQuestions(game);
  const [players, answers] = await Promise.all([
    db.player.findMany({ where: { gameId: game.id }, orderBy: { joinedAt: "asc" } }),
    db.answer.findMany({ where: { gameId: game.id } }),
  ]);
  const upTo = game.phase === "finished" || game.phase === "standings" ? game.qIndex + 1 : Math.max(0, game.qIndex);
  const board = rankPlayers(players, scorePlayers(players, answers, questions.map((q) => q.points), upTo, game.streakLength, game.streakBonus));
  const pick = new Map(answers.map((a) => [`${a.playerId}:${a.qIndex}`, a]));
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["Rank", "Name", "Staff ID", "Department", "Points", "Correct", "Streak bonus", "Time on correct (s)",
    ...questions.map((q) => `Q${q.number} (${q.correct})`)];
  const lines = [head.map(esc).join(",")];
  for (const r of board) {
    lines.push([
      r.rank, r.name, r.staffId, r.department ?? "", r.points, r.correct, r.bonus, (r.timeMs / 1000).toFixed(2),
      ...questions.map((_, i) => {
        const a = pick.get(`${r.id}:${i}`);
        return a ? `${a.choice}${a.correct ? " ✓" : ""}` : "";
      }),
    ].map(esc).join(","));
  }
  return "﻿" + lines.join("\n");
}
