import {
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Post,
} from "@nestjs/common";
import { ApiCookieAuth, ApiTags } from "@nestjs/swagger";
import type { Prisma, Role } from "@prisma/client";
import type { z } from "zod";
import {
  membershipSchema,
  memberRoleSchema,
  organizationSchema,
} from "@ledgerflow/shared";
import { audit } from "../audit/audit";
import { assertAdmin, CurrentActor, type Actor } from "../platform/context";
import { Database } from "../platform/database";
import { BodyDoc, Id, Input } from "../platform/http";

@Injectable()
class OrganizationsService {
  constructor(private readonly db: Database) {}

  get(actor: Actor) {
    return this.db.organization.findUniqueOrThrow({
      where: { id: actor.organizationId },
    });
  }

  async update(actor: Actor, input: z.output<typeof organizationSchema>) {
    assertAdmin(actor);
    return this.db.$transaction(async (tx) => {
      const organization = await tx.organization.update({
        where: { id: actor.organizationId },
        data: input,
      });
      await audit(
        tx,
        actor,
        "ORGANIZATION_UPDATED",
        "Organization",
        organization.id,
      );
      return organization;
    });
  }

  async members(actor: Actor) {
    assertAdmin(actor);
    return this.db.membership.findMany({
      where: { organizationId: actor.organizationId },
      select: {
        role: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
    });
  }

  async add(actor: Actor, input: z.output<typeof membershipSchema>) {
    assertAdmin(actor);
    return this.db.$transaction(async (tx) => {
      await this.lockForMemberChange(tx, actor);
      const user = await tx.user.findUnique({
        where: { email: input.email.toLowerCase() },
        select: { id: true },
      });
      if (!user)
        throw new NotFoundException("No registered user has that email.");
      const membership = await tx.membership.create({
        data: {
          organizationId: actor.organizationId,
          userId: user.id,
          role: input.role,
        },
      });
      await audit(tx, actor, "MEMBER_ADDED", "Membership", user.id, {
        role: input.role,
      });
      return membership;
    });
  }

  async change(actor: Actor, userId: string, role?: Role) {
    assertAdmin(actor);
    return this.db.$transaction(async (tx) => {
      await this.lockForMemberChange(tx, actor);
      const organizationId = actor.organizationId;
      const where = { organizationId_userId: { organizationId, userId } };
      const target = await tx.membership.findUnique({ where });
      if (!target) throw new NotFoundException("Member was not found.");
      if (
        target.role === "ADMIN" &&
        role !== "ADMIN" &&
        (await tx.membership.count({
          where: { organizationId, role: "ADMIN" },
        })) === 1
      ) {
        throw new ConflictException(
          "The organization must retain an administrator.",
        );
      }
      if (!role) {
        await tx.membership.delete({ where });
        await audit(tx, actor, "MEMBER_REMOVED", "Membership", userId);
        return;
      }
      if (role !== target.role) {
        await tx.membership.update({ where, data: { role } });
        await audit(tx, actor, "MEMBER_ROLE_CHANGED", "Membership", userId, {
          previousRole: target.role,
          role,
        });
      }
      return { role };
    });
  }

  private async lockForMemberChange(
    tx: Prisma.TransactionClient,
    actor: Actor,
  ) {
    await tx.$queryRaw`SELECT id FROM "Organization" WHERE id = ${actor.organizationId}::uuid FOR UPDATE`;
    const current = await tx.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: actor.organizationId,
          userId: actor.userId,
        },
      },
    });
    assertAdmin({ ...actor, role: current?.role ?? "MEMBER" });
  }
}

@ApiTags("Organization")
@ApiCookieAuth("ledgerflow_session")
@Controller("organizations/current")
class OrganizationsController {
  constructor(private readonly service: OrganizationsService) {}
  @Get()
  get(@CurrentActor() actor: Actor) {
    return this.service.get(actor);
  }
  @Patch()
  @BodyDoc(organizationSchema)
  update(
    @CurrentActor() actor: Actor,
    @Input(organizationSchema) input: z.output<typeof organizationSchema>,
  ) {
    return this.service.update(actor, input);
  }
  @Get("members")
  members(@CurrentActor() actor: Actor) {
    return this.service.members(actor);
  }
  @Post("members")
  @BodyDoc(membershipSchema)
  add(
    @CurrentActor() actor: Actor,
    @Input(membershipSchema) input: z.output<typeof membershipSchema>,
  ) {
    return this.service.add(actor, input);
  }
  @Patch("members/:id")
  @BodyDoc(memberRoleSchema)
  change(
    @CurrentActor() actor: Actor,
    @Id() id: string,
    @Input(memberRoleSchema) input: z.output<typeof memberRoleSchema>,
  ) {
    return this.service.change(actor, id, input.role);
  }
  @Delete("members/:id")
  @HttpCode(204)
  async remove(@CurrentActor() actor: Actor, @Id() id: string) {
    await this.service.change(actor, id);
  }
}
@Module({
  controllers: [OrganizationsController],
  providers: [OrganizationsService],
})
export class OrganizationsModule {}
