// Where a 401 from the API leads. The auth module (E33-01) provides the real sign-in screen; this placeholder only
// makes the navigation observable.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function SignInPage(): ReactNode {
  const { t } = useTranslation();
  return (
    <main>
      <h1>{t("signIn.title")}</h1>
    </main>
  );
}
