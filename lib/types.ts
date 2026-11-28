export type Phase = "lobby" | "question" | "review" | "standings" | "finished";
export type Letter = "A" | "B" | "C" | "D";
export const LETTERS: Letter[] = ["A", "B", "C", "D"];

export interface QuestionView {
  number: number; category: string; product: string; text: string; options: string[];
}

export interface LeaderRow {
  rank: number; id: string; name: string; staffId?: string; department?: string | null;
  points: number; correct: number; bonus: number; streak: number; timeMs: number;
}

export interface ReviewData extends QuestionView {
  qIndex: number;
  correct: Letter;
  explanation: string;
  points: number;
  counts: number[]; // answers per option A-D
  correctPlayers: { name: string; ms: number; bonus: boolean }[]; // fastest first
  wrongPlayers: { name: string; choice: Letter }[];
  noAnswer: string[];
}

export interface OverviewRow {
  qIndex: number; number: number; product: string; correct: Letter; correctCount: number; answered: number;
}

export interface PublicState {
  code: string;
  phase: Phase;
  qIndex: number;
  total: number;
  roundSize: number;
  round: number; // 1-based round of qIndex
  rounds: number;
  reviewIndex: number; // -1 = overview; 0..roundSize-1 = question within round
  questionSeconds: number;
  streakLength: number;
  streakBonus: number;
  endsAt: number;
  serverNow: number;
  closed: boolean; // question time is up
  question: QuestionView | null;
  playerCount: number;
}

export interface HostState extends PublicState {
  players: string[];
  answered: number;
  overview: { rows: OverviewRow[]; bonuses: string[] } | null;
  review: ReviewData | null;
  leaderboard: LeaderRow[] | null;
}

export interface MeState {
  name: string;
  choice: Letter | null; // answer to the open question
  reviewed: { number: number; choice: Letter | null; correct: Letter; isCorrect: boolean; points: number; bonus: number } | null;
  points: number; correct: number; bonus: number; streak: number;
  rank: number | null; of: number;
}

export interface PlayerState extends PublicState {
  me: MeState | null;
  top: LeaderRow[] | null;
}

export const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export const EVENT = "Refresher Training 2026";
export const ACTIVITY = "Product Champion";

export function catClass(category?: string) {
  return category?.startsWith("Business") ? "cat-business" : "cat-accounts";
}

/** First/last qIndex of the round containing q. */
export function roundBounds(q: number, roundSize: number, total: number) {
  const start = Math.floor(Math.max(0, q) / roundSize) * roundSize;
  return { start, end: Math.min(total, start + roundSize) - 1 };
}
