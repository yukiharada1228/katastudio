export type PendingOrder = { readonly status: 'pending'; readonly id: string };
export type PaidOrder = { readonly status: 'paid'; readonly id: string; readonly paidAt: number };
export type ShippedOrder = { readonly status: 'shipped'; readonly id: string; readonly trackingNo: string };
export type Order = PendingOrder | PaidOrder | ShippedOrder;

export function pay(order: PendingOrder, paidAt: number): PaidOrder {
  return { status: 'paid', id: order.id, paidAt };
}

export function ship(order: PaidOrder, trackingNo: string): ShippedOrder {
  return { status: 'shipped', id: order.id, trackingNo };
}
