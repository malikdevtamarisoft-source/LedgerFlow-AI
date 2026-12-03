import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import type { Role } from "@prisma/client";
import type { Request } from "express";

export type Actor = {
  userId: string;
  organizationId: string;
  role: Role;
  sessionId: string;
};
export type SessionRequest = Request & { actor?: Actor };
export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const actor = context.switchToHttp().getRequest<SessionRequest>().actor;
    if (!actor) throw new ForbiddenException();
    return actor;
  },
);
export function assertAdmin(actor: Actor) {
  if (actor.role !== "ADMIN")
    throw new ForbiddenException("Administrator access is required.");
}
