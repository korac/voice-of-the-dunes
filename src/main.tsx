import { createRoot } from "react-dom/client";
import "./style.css";

const root = createRoot(document.getElementById("root")!);

/** Phones and tablets without a mouse. */
const phone = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
const webgl = !!document.createElement("canvas").getContext("webgl2");

// Loaded apart, so a phone never downloads the game.
if (phone || !webgl) void import("./ui/Phone").then(({ Phone }) => root.render(<Phone reason={phone ? "phone" : "no-webgl"} />));
else void import("./App").then(({ App }) => root.render(<App />));
