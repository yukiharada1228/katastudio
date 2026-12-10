// Browser entry of the booking fixture for the E2E suite (E38-06): the same shape as the starter's
// apps/web/src/main.tsx, rendering the fixture's app (test/fixtures/booking/apps/web) instead of the starter's.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { BrowserRouter } from "react-router";
import { BookingApp } from "../../../../test/fixtures/booking/apps/web/src/app";
import i18n from "../../../../test/fixtures/booking/apps/web/src/i18n/config";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html has no #root element.");

createRoot(container).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <BrowserRouter>
        <BookingApp />
      </BrowserRouter>
    </I18nextProvider>
  </StrictMode>,
);
