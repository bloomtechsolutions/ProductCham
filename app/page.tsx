import Link from "next/link";
import { Brand } from "@/components/Brand";
import { ACTIVITY, EVENT } from "@/lib/types";

export default function Home() {
  return (
    <>
      <header className="topbar"><Brand /></header>
      <main className="wrap narrow">
        <div className="hero">
          <div>
            <div className="eyebrow">{EVENT}</div>
            <h1>Are you the <span>{ACTIVITY}</span>?</h1>
          </div>
          <p className="muted" style={{ fontSize: "1.1rem", margin: 0 }}>
            A rapid-fire multiple-choice challenge on BML products and services.
          </p>
          <div className="rules card">
            <div className="rule"><i>1</i><span>Scan the QR code on the screen and register.</span></div>
            <div className="rule"><i>2</i><span>15 questions, A to D. Answers are revealed after every 5.</span></div>
            <div className="rule"><i>3</i><span>3 correct in a row earns bonus points. Highest points wins; ties go to the fastest.</span></div>
          </div>
          <Link className="btn lg" href="/join">Join a game</Link>
          <Link className="btn ghost" href="/host">Host a game</Link>
        </div>
      </main>
    </>
  );
}
