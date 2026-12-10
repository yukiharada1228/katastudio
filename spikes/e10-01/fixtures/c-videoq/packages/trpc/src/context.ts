import type { RpcCaller } from './contracts.ts';

export interface TrpcContext {
  call: RpcCaller;
}
