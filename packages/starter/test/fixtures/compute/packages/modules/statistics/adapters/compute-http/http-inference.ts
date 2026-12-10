// The Inference Port over HTTP (E11-02): calls the optional Python compute service through the generated client
// (kata-compute.generated.ts, from services/compute/openapi.json) and the platform client, which checks the
// response with the generated Zod schema. Failures become the port's InferenceFailure; nothing is thrown.
import { callCompute, type ComputeClientConfig, type ComputeFailure } from "../../../../platform/compute/http-client";
import { err, ok } from "../../../../shared/result";
import type { InferenceFailure, InferencePort } from "../../application/ports";
import { endpoints } from "./kata-compute.generated";

function toInferenceFailure(failure: ComputeFailure): InferenceFailure {
  switch (failure.kind) {
    case "not-configured":
      return { kind: "not-configured" };
    case "unreachable":
    case "timeout":
      return { kind: "unavailable", reason: failure.kind };
    case "service-error":
      return { kind: "unavailable", reason: "service-error" };
    case "rejected":
      return { kind: "rejected", code: failure.code };
    case "contract-violation":
      return { kind: "contract-violation" };
  }
}

export function createHttpInference(config: ComputeClientConfig): InferencePort {
  return {
    async summarize(sample) {
      const result = await callCompute(config, endpoints.summarize, { values: [...sample] });
      return result.ok ? ok(result.value) : err(toInferenceFailure(result.error));
    },
  };
}
