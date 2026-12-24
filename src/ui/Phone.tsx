import { useState } from "react";
import { names } from "../names";

/** What phones get instead of the game: the eruption on a loop, and a link to take to a computer. */
export function Phone({ reason }: { reason: "phone" | "no-webgl" }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const link = window.location.origin + window.location.pathname;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      window.prompt("Copy this link", link);
    }
  };
  return (
    <main className="phone">
      <video src="/eruption.mp4" poster="/eruption.jpg" autoPlay muted loop playsInline aria-hidden="true" />
      <div>
        <h1>{names.title}</h1>
        <p>{reason === "phone" ? "This one needs a mouse and a big screen. Play it on your computer." : "This browser can't draw the game. Try a current Chrome, Safari, Firefox or Edge."}</p>
        <button type="button" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
      </div>
    </main>
  );
}
