import { listNotices, type NoticeRepository } from '../../../../packages/application/notification/index.ts';
import { listNoticesInput } from '../../../../packages/contracts/notification.ts';
import { t } from '../trpc.ts';

export function notificationRouter(deps: { readonly notices: NoticeRepository }) {
  return t.router({
    list: t.procedure.input(listNoticesInput).query(({ input }) => listNotices(deps, input)),
  });
}
