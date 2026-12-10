import { refund } from '../../payment/application/refund.ts';

export const cancel = (id: string): void => refund(id);
