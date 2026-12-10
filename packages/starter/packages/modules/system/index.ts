// Public entry of the system module. Other modules and apps/* import only this file (ADR-041).
export { systemRouter } from "./adapters/router";
export type { Echo, EchoDeps } from "./application/echo";
export { ECHO_MAX_CHARS } from "./contracts";
