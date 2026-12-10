// One booking, read by the id in the path, with a form to change it and a button to delete it (E38-06: the update
// and delete steps of the CRUD E2E scenario, test/e2e/). A change is written into the cached booking and list; a
// deletion drops the booking from the cached list and returns to it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { upsertListItem } from "../lib/cache";
import { errorMessage } from "../lib/error-message";
import { QueryStatus } from "../lib/query-status";
import { trpc } from "../lib/trpc";

interface Booking {
  readonly id: string;
  readonly slot: string;
  readonly partySize: number;
  readonly status: "active" | "cancelled";
}

function EditBookingForm({ booking }: { readonly booking: Booking }): ReactNode {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [slot, setSlot] = useState(booking.slot);
  const [partySize, setPartySize] = useState(String(booking.partySize));
  const listKey = trpc.booking.list.queryKey();

  const update = useMutation(
    trpc.booking.update.mutationOptions({
      onSuccess: async (updated) => {
        queryClient.setQueryData(trpc.booking.get.queryKey({ id: updated.id }), updated);
        await upsertListItem(queryClient, { queryKey: listKey, item: updated });
      },
    }),
  );
  const remove = useMutation(
    trpc.booking.delete.mutationOptions({
      onSuccess: async ({ id }) => {
        await queryClient.cancelQueries({ queryKey: listKey, exact: true });
        queryClient.setQueryData<readonly Booking[]>(listKey, (list) => list?.filter((item) => item.id !== id));
        queryClient.removeQueries({ queryKey: trpc.booking.get.queryKey({ id }) });
        await navigate("/bookings");
      },
    }),
  );

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    update.mutate({ id: booking.id, slot, partySize: Number(partySize) });
  };
  const failed = update.isError ? update.error : remove.isError ? remove.error : null;

  return (
    <>
      {booking.status === "active" ? (
        <form onSubmit={submit} aria-label={t("bookings.edit")}>
          <label>
            {t("bookings.slot")}
            <input name="slot" value={slot} onChange={(e) => setSlot(e.target.value)} />
          </label>
          <label>
            {t("bookings.partySize")}
            <input name="partySize" type="number" value={partySize} onChange={(e) => setPartySize(e.target.value)} />
          </label>
          <button type="submit" disabled={update.isPending}>
            {t("bookings.save")}
          </button>
          {update.isSuccess ? <p role="status">{t("bookings.saved")}</p> : null}
        </form>
      ) : null}
      <button type="button" onClick={() => remove.mutate({ id: booking.id })} disabled={remove.isPending}>
        {t("bookings.delete")}
      </button>
      {failed !== null ? <p role="alert">{errorMessage(failed, t, i18n)}</p> : null}
    </>
  );
}

export function BookingDetailPage(): ReactNode {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const booking = useQuery(trpc.booking.get.queryOptions({ id }));

  return (
    <main>
      <h1>{t("bookings.detailTitle")}</h1>
      <QueryStatus query={booking}>
        {(value) => (
          <>
            <dl>
              <dt>{t("bookings.slot")}</dt>
              <dd>{value.slot}</dd>
              <dt>{t("bookings.partySize")}</dt>
              <dd>{value.partySize}</dd>
              <dd>{t(`bookings.${value.status}`)}</dd>
            </dl>
            <EditBookingForm key={value.id} booking={value} />
          </>
        )}
      </QueryStatus>
      <Link to="/bookings">{t("bookings.back")}</Link>
    </main>
  );
}
