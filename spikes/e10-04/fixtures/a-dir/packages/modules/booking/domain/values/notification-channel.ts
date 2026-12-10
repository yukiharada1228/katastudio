// A value object that is a discriminated union. It is not a lifecycle state.
export type NotificationChannel = { readonly kind: 'email'; readonly address: string } | { readonly kind: 'sms'; readonly phone: string };
