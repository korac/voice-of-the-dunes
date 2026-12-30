import { createRoot } from "react-dom/client";
import "./style.css";

const root = createRoot(document.getElementById("root")!);
const webgl = !!document.createElement("canvas").getContext("webgl2");

// Loaded apart, so nobody downloads the game who cannot play it.
if (webgl) void import("./App").then(({ App }) => root.render(<App />));
else void import("./ui/Unsupported").then(({ Unsupported }) => root.render(<Unsupported />));
void import("./stats").then(({ countVisit }) => countVisit(webgl));
