// Messages of the booking screens, added to the app's i18next instance next to the base messages.
import i18n from "./config";

const en = {
  bookings: {
    title: "Bookings",
    empty: "No bookings yet.",
    slot: "Slot",
    partySize: "Party size",
    create: "Book",
    cancel: "Cancel booking",
    active: "active",
    cancelled: "cancelled",
    back: "All bookings",
    detailTitle: "Booking",
    edit: "Change booking",
    save: "Save changes",
    saved: "Saved.",
    delete: "Delete booking",
  },
  signIn: {
    title: "Sign in",
  },
};

const ja: typeof en = {
  bookings: {
    title: "予約",
    empty: "予約はまだありません。",
    slot: "日時",
    partySize: "人数",
    create: "予約する",
    cancel: "予約を取り消す",
    active: "有効",
    cancelled: "取消済み",
    back: "予約一覧",
    detailTitle: "予約",
    edit: "予約を変更",
    save: "変更を保存",
    saved: "保存しました。",
    delete: "予約を削除",
  },
  signIn: {
    title: "ログイン",
  },
};

i18n.addResourceBundle("en", "translation", en, true, false);
i18n.addResourceBundle("ja", "translation", ja, true, false);
