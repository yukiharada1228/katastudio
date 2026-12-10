// List of bookings with a create form and a cancel button per booking. A successful mutation writes its result
// into the cached list (upsertListItem), so the list shows it without fetching again.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { upsertListItem } from "../lib/cache";
import { errorMessage } from "../lib/error-message";
import { QueryStatus } from "../lib/query-status";
import { trpc } from "../lib/trpc";

export function BookingsPage(): ReactNode {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [slot, setSlot] = useState("");
  const [partySize, setPartySize] = useState("2");

  const list = useQuery(trpc.booking.list.queryOptions());
  const listKey = trpc.booking.list.queryKey();
  const create = useMutation(
    trpc.booking.create.mutationOptions({
      onSuccess: (created) => upsertListItem(queryClient, { queryKey: listKey, item: created }),
    }),
  );
  const cancel = useMutation(
    trpc.booking.cancel.mutationOptions({
      onSuccess: (cancelled) => upsertListItem(queryClient, { queryKey: listKey, item: cancelled }),
    }),
  );

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    create.mutate({ slot, partySize: Number(partySize) });
  };

  return (
    <main>
      <h1>{t("bookings.title")}</h1>
      <form onSubmit={submit}>
        <label>
          {t("bookings.slot")}
          <input name="slot" value={slot} onChange={(e) => setSlot(e.target.value)} placeholder="2026-12-24T19:00" />
        </label>
        <label>
          {t("bookings.partySize")}
          <input name="partySize" type="number" value={partySize} onChange={(e) => setPartySize(e.target.value)} />
        </label>
        <button type="submit" disabled={create.isPending}>
          {t("bookings.create")}
        </button>
        {create.isError ? <p role="alert">{errorMessage(create.error, t, i18n)}</p> : null}
      </form>
      {cancel.isError ? <p role="alert">{errorMessage(cancel.error, t, i18n)}</p> : null}
      <QueryStatus query={list}>
        {(bookings) =>
          bookings.length === 0 ? (
            <p>{t("bookings.empty")}</p>
          ) : (
            <ul aria-label={t("bookings.title")}>
              {bookings.map((booking) => (
                <li key={booking.id}>
                  <Link to={`/bookings/${encodeURIComponent(booking.id)}`}>
                    {booking.slot} ({booking.partySize})
                  </Link>{" "}
                  <span>{t(`bookings.${booking.status}`)}</span>
                  {booking.status === "active" ? (
                    <button type="button" onClick={() => cancel.mutate({ id: booking.id })} disabled={cancel.isPending}>
                      {t("bookings.cancel")}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        }
      </QueryStatus>
    </main>
  );
}
