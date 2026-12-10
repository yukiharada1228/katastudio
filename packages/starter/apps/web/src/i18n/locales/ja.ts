// Japanese messages of the web base. They must have the same keys as en.ts (the type checks it).
import type { Messages } from "./en";

export const ja: Messages = {
  common: {
    loading: "読み込み中…",
    retry: "再試行",
    messages: {
      connectionFailed: "サーバーに接続できませんでした。接続を確認して、もう一度お試しください。",
      offline: "オフラインです。接続が戻るとデータを読み込みます。",
      unknownError: "問題が発生しました。",
    },
  },
  errors: {
    UNAUTHORIZED: "もう一度ログインしてください。",
    FORBIDDEN: "この操作の権限がありません。",
    NOT_FOUND: "見つかりません。",
    CONFLICT: "ほかの操作で変更されています。",
    VALIDATION_ERROR: "入力内容を確認してください。",
    SERVICE_UNAVAILABLE: "現在利用できません。しばらくしてからお試しください。",
    INTERNAL_SERVER_ERROR: "サーバーで問題が発生しました。",
  },
  home: {
    title: "ようこそ",
    lead: "アプリが起動しました。画面と機能は、作りながらここに追加されます。",
  },
  notFound: {
    title: "ページが見つかりません",
    back: "トップページへ戻る",
  },
};
