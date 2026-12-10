// Browser entry: the CSS entry (first, so that its layer order holds: ADR-032 (3)), the app theme, i18n, the router
// (declarative mode) and the app.
import "./ui/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { BrowserRouter } from "react-router";
import { App } from "./app";
import i18n from "./i18n/config";
import { AppTheme } from "./ui/app-theme";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

createRoot(container).render(
  <StrictMode>
    <AppTheme>
      <I18nextProvider i18n={i18n}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </I18nextProvider>
    </AppTheme>
  </StrictMode>,
);
