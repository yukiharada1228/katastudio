// Demo page of the build check: the CSS entry first, then the app theme around the welcome panel. The mode comes from
// ?mode=light|dark (default: system).
import "../src/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppTheme, type ColorMode } from "../src/app-theme";
import { WelcomePanel } from "../src/welcome-panel";

const param = new URLSearchParams(window.location.search).get("mode");
const mode: ColorMode = param === "light" || param === "dark" ? param : "system";
const container = document.getElementById("root");
if (container === null) throw new Error("demo/index.html has no #root element.");

createRoot(container).render(
  <StrictMode>
    <AppTheme mode={mode}>
      <main>
        <WelcomePanel title="Welcome" lead="Your app is running." />
      </main>
    </AppTheme>
  </StrictMode>,
);
