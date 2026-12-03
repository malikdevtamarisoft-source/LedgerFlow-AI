import { Controller, Get, Module } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import type { Actor } from "../platform/context";
import { assertAdmin, CurrentActor } from "../platform/context";
import { Database } from "../platform/database";
import {
  Filters,
  offset,
  pageOf,
  pagination,
  type PageFilters,
} from "../platform/http";

export function audit(
  tx: Prisma.TransactionClient,
  actor: Pick<Actor, "organizationId" | "userId">,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata?: Prisma.InputJsonObject,
) {
  return tx.auditEvent.create({
    data: {
      organizationId: actor.organizationId,
      actorId: actor.userId,
      action,
      resourceType,
      resourceId,
      metadata,
    },
  });
}

@ApiTags("Audit")
@Controller("audit-events")
class AuditController {
  constructor(private readonly db: Database) {}
  @Get()
  async list(
    @CurrentActor() actor: Actor,
    @Filters(pagination) filter: PageFilters,
  ) {
    assertAdmin(actor);
    const where = { organizationId: actor.organizationId };
    const [items, count] = await this.db.$transaction([
      this.db.auditEvent.findMany({
        where,
        ...offset(filter),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { actor: { select: { name: true } } },
      }),
      this.db.auditEvent.count({ where }),
    ]);
    return pageOf(items, count, filter);
  }
}
@Module({ controllers: [AuditController] })
export class AuditModule {}
