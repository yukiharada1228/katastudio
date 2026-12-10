// The screen text of an API failure. Built from the error's code only (the contract's messages are fixed English
// constants; exception text never reaches the screen). The full error catalog with recovery steps is E18-05's.
import { ApiCallError, ApiTransportError } from "../api/client";

export interface ErrorText {
  readonly title: string;
  readonly description: string;
  /** The server's request id, to find the entry in the Studio server log. */
  readonly requestId: string | null;
}

export function errorText(error: unknown, what: string): ErrorText {
  if (error instanceof ApiCallError) {
    const requestId = error.requestId;
    switch (error.code) {
      case "SERVICE_UNAVAILABLE":
      case "TOO_MANY_REQUESTS":
        return { title: `${what}できませんでした`, description: "Studioが一時的に応答できません。少し待ってから再試行してください。", requestId };
      case "INTERNAL_SERVER_ERROR":
        return { title: `${what}できませんでした`, description: "Studioで内部エラーが起きました。Studioを起動したターミナルのログを確認してください。", requestId };
      case "CONFLICT":
        return { title: `${what}できませんでした`, description: "ほかの操作と重なりました。表示を読み直してから、もう一度操作してください。", requestId };
      case "NOT_FOUND":
        return { title: `${what}できませんでした`, description: "対象のプロジェクトが見つかりません。一覧を読み直してください。", requestId };
      case "BAD_REQUEST":
        return { title: `${what}できませんでした`, description: "入力の内容を確認してください。", requestId };
      default:
        return { title: `${what}できませんでした`, description: "Studioが要求を受け付けませんでした。", requestId };
    }
  }
  if (error instanceof ApiTransportError && error.kind === "network")
    return { title: `${what}できませんでした`, description: "Studioのローカルサーバに接続できません。Studioが起動しているか確認してください。", requestId: null };
  return { title: `${what}できませんでした`, description: "Studioから想定外の応答がありました。", requestId: null };
}
