import { t } from '../../../platform/trpc.ts';
import { listNotices } from '../application/list-notices.ts';
import type { NoticeRepository } from '../application/ports.ts';
import { listNoticesInput } from '../contracts.ts';

export function notificationRouter(deps: { readonly notices: NoticeRepository }) {
  return t.router({
    list: t.procedure.input(listNoticesInput).query(({ input }) => listNotices(deps, input)),
  });
}
