export interface TrpcContext extends Record<string, unknown> {
  userId: string | null;
}
