// One booking, read by the id in the path.
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { QueryStatus } from "../lib/query-status";
import { trpc } from "../lib/trpc";

export function BookingDetailPage(): ReactNode {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const booking = useQuery(trpc.booking.get.queryOptions({ id }));

  return (
    <main>
      <h1>{t("bookings.detailTitle")}</h1>
      <QueryStatus query={booking}>
        {(value) => (
          <dl>
            <dt>{t("bookings.slot")}</dt>
            <dd>{value.slot}</dd>
            <dt>{t("bookings.partySize")}</dt>
            <dd>{value.partySize}</dd>
            <dd>{t(`bookings.${value.status}`)}</dd>
          </dl>
        )}
      </QueryStatus>
      <Link to="/bookings">{t("bookings.back")}</Link>
    </main>
  );
}
