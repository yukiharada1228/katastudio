// The welcome panel of a new app (E09-04, E39-02): a heading and a lead line, built from the design system's
// pre-built components and Tailwind utilities only (ADR-032 (2)). The texts come from the caller (i18n).
//
// Source: packages/starter-ui of KataStudio (MIT), copied into the generated app as apps/web/src/ui/welcome-panel.tsx.
import type { ReactNode } from "react";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";

export interface WelcomePanelProps {
  readonly title: string;
  readonly lead: string;
}

export function WelcomePanel({ title, lead }: WelcomePanelProps): ReactNode {
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-3 px-6 py-12" aria-labelledby="welcome-title">
      <Heading level={1} id="welcome-title">
        {title}
      </Heading>
      <Text as="p" color="secondary">
        {lead}
      </Text>
    </section>
  );
}
