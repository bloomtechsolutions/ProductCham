import type { LeaderRow } from "./types";

export interface AnswerLite { playerId: string; qIndex: number; correct: boolean; ms: number }
export interface PlayerLite { id: string; name: string; staffId: string; department: string | null }

export interface PlayerScore {
  points: number; correct: number; bonus: number; streak: number; bestStreak: number; timeMs: number;
  /** qIndexes where this player earned a streak bonus */
  bonusAt: Set<number>;
}

/**
 * Scores questions 0..upTo-1.
 * Correct answer = the question's points. Every `streakLength` correct answers in a row
 * (3, 6, 9 … consecutive) earns `streakBonus` extra points. A wrong or missing answer resets the streak.
 */
export function scorePlayers(
  players: PlayerLite[], answers: AnswerLite[], questionPoints: number[], upTo: number,
  streakLength: number, streakBonus: number,
): Map<string, PlayerScore> {
  const byPlayer = new Map<string, Map<number, AnswerLite>>();
  for (const a of answers) {
    if (!byPlayer.has(a.playerId)) byPlayer.set(a.playerId, new Map());
    byPlayer.get(a.playerId)!.set(a.qIndex, a);
  }
  const out = new Map<string, PlayerScore>();
  for (const p of players) {
    const mine = byPlayer.get(p.id) ?? new Map<number, AnswerLite>();
    const s: PlayerScore = { points: 0, correct: 0, bonus: 0, streak: 0, bestStreak: 0, timeMs: 0, bonusAt: new Set() };
    for (let q = 0; q < upTo; q++) {
      const a = mine.get(q);
      if (a?.correct) {
        s.correct++;
        s.points += questionPoints[q] ?? 0;
        s.timeMs += a.ms;
        s.streak++;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
        if (streakLength > 0 && s.streak % streakLength === 0) {
          s.bonus += streakBonus;
          s.points += streakBonus;
          s.bonusAt.add(q);
        }
      } else {
        s.streak = 0;
      }
    }
    out.set(p.id, s);
  }
  return out;
}

/** Highest points first; on a draw, the lowest total time across correct answers wins. */
export function rankPlayers(players: PlayerLite[], scores: Map<string, PlayerScore>): LeaderRow[] {
  return players
    .map((p) => {
      const s = scores.get(p.id)!;
      return {
        rank: 0, id: p.id, name: p.name, staffId: p.staffId, department: p.department,
        points: s.points, correct: s.correct, bonus: s.bonus, streak: s.streak, timeMs: s.timeMs,
      };
    })
    .sort((a, b) => b.points - a.points || a.timeMs - b.timeMs || a.name.localeCompare(b.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}
