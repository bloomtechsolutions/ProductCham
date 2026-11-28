"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCountdown, usePoll } from "./usePoll";
import { roundBounds, type HostState } from "./types";

export const NEXT_DELAY_MS = 3000; // pause between questions inside a round
const AUTO_KEY = "bmlpc:auto";

export function readAuto() {
  try { return localStorage.getItem(AUTO_KEY) !== "0"; } catch { return true; }
}
export function writeAuto(v: boolean) {
  try { localStorage.setItem(AUTO_KEY, v ? "1" : "0"); } catch {}
}

/** Where the "next" action leads from the current state, for button labels. */
export function nextStep(d: HostState) {
  const { start, end } = roundBounds(d.qIndex, d.roundSize, d.total);
  const lastRound = end >= d.total - 1;
  switch (d.phase) {
    case "lobby": return { label: `Start game (${d.players.length} players)`, disabled: d.players.length === 0 };
    case "question":
      if (!d.closed) return { label: "Close question now", disabled: false };
      return { label: d.qIndex >= end ? `Review round ${d.round} answers` : "Next question", disabled: false };
    case "review":
      if (d.reviewIndex < end - start) return { label: d.reviewIndex < 0 ? `Show Q${start + 1} answer` : `Next: Q${start + d.reviewIndex + 2} answer`, disabled: false };
      return { label: lastRound ? "Show final results" : `Show round ${d.round} standings`, disabled: false };
    case "standings": return { label: `Start round ${d.round + 1}`, disabled: false };
    default: return null;
  }
}

/**
 * Polls host state and exposes controls. With `auto`, closes a question once everyone has answered
 * and moves to the next question after a short pause (never past the end of a round: the
 * facilitator starts each review themselves).
 */
export function useHostGame(code: string, hostToken: string, auto: boolean) {
  const { data, error, offset, refresh } = usePoll<HostState>(`/api/game/${code}?host=${encodeURIComponent(hostToken)}`, 1000);
  const remaining = useCountdown(data?.phase === "question" ? data.endsAt : undefined, offset);
  const untilNext = useCountdown(data?.phase === "question" ? data.endsAt + NEXT_DELAY_MS : undefined, offset);
  const [busy, setBusy] = useState(false);
  const sent = useRef("");

  const act = useCallback(
    async (action: string, d: HostState | null = data) => {
      setBusy(true);
      try {
        await fetch(`/api/game/${code}/control`, {
          method: "POST",
          body: JSON.stringify({ hostToken, action, expect: d ? { phase: d.phase, qIndex: d.qIndex, reviewIndex: d.reviewIndex } : undefined }),
        });
        refresh();
      } finally {
        setBusy(false);
      }
    },
    [code, hostToken, refresh, data],
  );

  useEffect(() => {
    if (!auto || !data || data.phase !== "question") return;
    const { end } = roundBounds(data.qIndex, data.roundSize, data.total);
    const allIn = data.players.length > 0 && data.answered >= data.players.length;
    if (!data.closed && allIn && remaining > 0 && sent.current !== `close:${data.qIndex}`) {
      sent.current = `close:${data.qIndex}`;
      act("close", data);
    } else if (data.closed && data.qIndex < end && untilNext <= 0 && sent.current !== `next:${data.qIndex}`) {
      sent.current = `next:${data.qIndex}`;
      act("next", data);
    }
  }, [auto, data, remaining, untilNext, act]);

  // Keyboard: → / Space / PageDown = next, ← / PageUp = back (works with presentation clickers).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.tagName === "BUTTON")) return;
      if (!data || busy) return;
      if (["ArrowRight", " ", "PageDown"].includes(e.key)) {
        e.preventDefault();
        if (data.phase === "lobby" ? data.players.length > 0 : data.phase !== "finished") act(data.phase === "lobby" ? "start" : "next");
      } else if (["ArrowLeft", "PageUp"].includes(e.key)) {
        e.preventDefault();
        act("prev");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data, busy, act]);

  return { data, error, remaining, untilNext, busy, act };
}
