// Welcome screen of the starter (E09-04, E39-02): what a new app shows at / before anything is built. It calls no API
// and shows no example data. The panel is starter-ui's (ui/welcome-panel.tsx).
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { WelcomePanel } from "../ui/welcome-panel";

export function HomePage(): ReactNode {
  const { t } = useTranslation();
  return (
    <main>
      <WelcomePanel title={t("home.title")} lead={t("home.lead")} />
    </main>
  );
}
