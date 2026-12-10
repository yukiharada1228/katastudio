// Shown instead of every screen when this tab has no Studio session (local edition of E18-01-AT01: there is no login;
// the screens are usable only from the page Studio opens when it starts). It shows no project information and calls
// no API.
import type { ReactNode } from "react";
import { Heading } from "@astryxdesign/core/Heading";

export function SessionRequired(): ReactNode {
  return (
    <section aria-labelledby="session-required-title" className="mx-auto flex max-w-2xl flex-col gap-4">
      <Heading level={1} id="session-required-title">
        Studioをもう一度開いてください
      </Heading>
      <p>
        この画面は、Studioを起動したときに開かれるページからだけ使えます。Studioにログインはありません。起動ごとに発行される一回限りの鍵で、このPCの利用者だけが使えるようにしています。
      </p>
      <p>ターミナルでStudioを起動し直すと、使えるページが開きます。このタブは閉じてかまいません。</p>
      <section aria-labelledby="claude-code-terms" className="flex flex-col gap-2">
        <Heading level={2} id="claude-code-terms">
          Claude Codeについて
        </Heading>
        <p>
          StudioはClaude Codeを同梱していません。Claude Codeは、あなたが公式の手順で導入・ログインし、あなた自身のClaudeの契約で使います。Studioは、Claude Codeの資格情報を読み取らず、外部へ何も送信しません。
        </p>
      </section>
    </section>
  );
}
