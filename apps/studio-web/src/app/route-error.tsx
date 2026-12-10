// The error boundary of the routes (react-router errorElement) and the page for an unknown address. Neither shows
// the exception: its text can carry paths or values; the browser console has the details.
import type { ReactNode } from "react";
import { Link, isRouteErrorResponse, useRouteError } from "react-router";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Shell } from "./shell";

export function RouteError(): ReactNode {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404)
    return (
      <Shell>
        <NotFound />
      </Shell>
    );
  return (
    <Shell>
      <section role="alert" aria-labelledby="route-error-title" className="mx-auto flex max-w-2xl flex-col gap-4">
        <Heading level={1} id="route-error-title">
          画面を表示できませんでした
        </Heading>
        <p>表示中に問題が起きました。再読み込みしても直らない場合は、Studioを起動し直してください。</p>
        <div className="flex gap-2">
          <Button label="再読み込み" variant="primary" onClick={() => window.location.reload()} />
          <Button label="ホームへ" variant="secondary" href="/" />
        </div>
      </section>
    </Shell>
  );
}

export function NotFound(): ReactNode {
  return (
    <section aria-labelledby="not-found-title" className="mx-auto flex max-w-2xl flex-col gap-4">
      <Heading level={1} id="not-found-title">
        ページが見つかりません
      </Heading>
      <p>
        <Link to="/">ホームへ戻る</Link>
      </p>
    </section>
  );
}
