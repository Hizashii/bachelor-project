// Shared HTTP handler shapes for feature route registration.
// It contains no route logic or feature dependencies.

import type { FastifyReply, FastifyRequest } from "fastify";
import type { AccessContext } from "../auth/permissions.ts";

export type Guard = <T>(
  handler: (
    context: AccessContext,
    request: FastifyRequest,
    reply: FastifyReply,
  ) => Promise<T> | T,
) => (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
