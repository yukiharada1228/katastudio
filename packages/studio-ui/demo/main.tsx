// Demo page of the build check: the Studio CSS entry first, the Studio theme (?mode=light|dark, default system), and
// the generated app in a preview frame when ?preview=<loopback URL on another origin> is given.
import "../src/studio.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Heading } from "@astryxdesign/core/Heading";
import { PreviewFrame, StudioTheme, type StudioColorMode } from "../src/index";

const params = new URLSearchParams(window.location.search);
const param = params.get("mode");
const mode: StudioColorMode = param === "light" || param === "dark" ? param : "system";
const preview = params.get("preview");
const container = document.getElementById("root");
if (container === null) throw new Error("demo/index.html has no #root element.");

createRoot(container).render(
  <StrictMode>
    <StudioTheme mode={mode}>
      <main className="flex flex-col gap-4 p-6">
        <Heading level={1}>Studio</Heading>
        {preview === null ? null : <PreviewFrame src={preview} title="Preview" className="h-96 w-full border-0" />}
      </main>
    </StudioTheme>
  </StrictMode>,
);
