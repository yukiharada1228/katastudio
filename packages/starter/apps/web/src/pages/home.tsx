// Welcome screen of the starter (E09-04): what a new app shows at / before anything is built. It calls no API and
// shows no example data.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function HomePage(): ReactNode {
  const { t } = useTranslation();
  return (
    <main>
      <h1>{t("home.title")}</h1>
      <p>{t("home.lead")}</p>
    </main>
  );
}
