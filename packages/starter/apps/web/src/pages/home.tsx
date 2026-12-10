// Start page of the starter. The welcome screen of E09-04 replaces its content.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function HomePage(): ReactNode {
  const { t } = useTranslation();
  return (
    <main>
      <h1>{t("home.title")}</h1>
    </main>
  );
}
