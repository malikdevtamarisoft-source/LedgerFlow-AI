import {
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Module,
  Post,
  Res,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import {
  randomBytes,
  scrypt as nativeScrypt,
  timingSafeEqual,
} from "node:crypto";
import { sign, verify } from "jsonwebtoken";
import type { Response } from "express";
import { z } from "zod";
import { loginSchema, registrationSchema } from "@ledgerflow/shared";
import { Database } from "../platform/database";
import { audit } from "../audit/audit";
import { configuration } from "../platform/config";
import { BodyDoc, Input } from "../platform/http";
import {
  CurrentActor,
  type Actor,
  type SessionRequest,
} from "../platform/context";

const scrypt = (value: string, salt: string, size: number) =>
  new Promise<Buffer>((resolve, reject) => {
    nativeScrypt(value, salt, size, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
const saltSize = 16;
const derivedSize = 64;
const cookie = "ledgerflow_session";
const publicKey = "ledgerflow.public";
const Public = () => SetMetadata(publicKey, true);
export { Public };

export async function hashPassword(value: string) {
  const salt = randomBytes(saltSize).toString("hex");
  return salt + ":" + (await scrypt(value, salt, derivedSize)).toString("hex");
}
async function checkPassword(value: string, stored?: string) {
  const [
    salt = "00000000000000000000000000000000",
    hash = "0".repeat(derivedSize * 2),
  ] = stored?.split(":") ?? [];
  return (
    timingSafeEqual(
      await scrypt(value, salt, derivedSize),
      Buffer.from(hash, "hex"),
    ) && Boolean(stored)
  );
}

@Injectable()
export class AuthService {
  constructor(private readonly db: Database) {}

  async register(input: z.output<typeof registrationSchema>) {
    const email = input.email.toLowerCase();
    if (
      await this.db.user.findUnique({ where: { email }, select: { id: true } })
    )
      throw new ConflictException("An account already uses this email.");
    const passwordHash = await hashPassword(input.password);
    const user = await this.db.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: { name: input.organization },
        select: { id: true },
      });
      const account = await tx.user.create({
        data: {
          email,
          name: input.name,
          passwordHash,
          memberships: {
            create: { role: "ADMIN", organizationId: organization.id },
          },
        },
        select: { id: true },
      });
      await audit(
        tx,
        { organizationId: organization.id, userId: account.id },
        "MEMBER_ADDED",
        "Membership",
        account.id,
        { role: "ADMIN" },
      );
      return account;
    });
    return this.newSession(user.id);
  }

  async login(input: z.output<typeof loginSchema>) {
    const user = await this.db.user.findUnique({
      where: { email: input.email.toLowerCase() },
    });
    if (!(await checkPassword(input.password, user?.passwordHash)) || !user)
      throw new UnauthorizedException("Invalid email or password.");
    return this.newSession(user.id);
  }

  private async newSession(userId: string) {
    const config = configuration();
    const expiresAt = new Date(Date.now() + config.SESSION_HOURS * 3600_000);
    const session = await this.db.session.create({
      data: { userId, expiresAt },
    });
    const token = sign({ sid: session.id }, config.JWT_SECRET, {
      subject: userId,
      issuer: "ledgerflow",
      audience: "ledgerflow-web",
      algorithm: "HS256",
      expiresIn: config.SESSION_HOURS * 3600,
    });
    return { token, expiresAt };
  }

  async authenticate(
    token: unknown,
    organization: string | undefined,
  ): Promise<Actor> {
    if (typeof token !== "string") throw new UnauthorizedException();
    let decoded;
    try {
      decoded = verify(token, configuration().JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: "ledgerflow",
        audience: "ledgerflow-web",
      });
    } catch {
      throw new UnauthorizedException("Your session has expired.");
    }
    if (
      typeof decoded === "string" ||
      !z.uuid().safeParse(decoded.sid).success ||
      !z.uuid().safeParse(decoded.sub).success
    )
      throw new UnauthorizedException();
    const session = await this.db.session.findFirst({
      where: {
        id: decoded.sid,
        userId: decoded.sub,
        expiresAt: { gt: new Date() },
      },
      select: { id: true, userId: true },
    });
    if (!session) throw new UnauthorizedException("Your session has expired.");
    if (organization && !z.uuid().safeParse(organization).success)
      throw new ForbiddenException("Organization access denied.");
    const membership = await this.db.membership.findFirst({
      where: {
        userId: session.userId,
        ...(organization ? { organizationId: organization } : {}),
      },
      orderBy: [{ createdAt: "asc" }, { organizationId: "asc" }],
    });
    if (!membership)
      throw new ForbiddenException("Organization access denied.");
    return {
      userId: session.userId,
      organizationId: membership.organizationId,
      role: membership.role,
      sessionId: session.id,
    };
  }

  async me(actor: Actor) {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: actor.userId },
      select: {
        id: true,
        name: true,
        email: true,
        memberships: {
          orderBy: [{ createdAt: "asc" }, { organizationId: "asc" }],
          select: {
            role: true,
            organization: { select: { id: true, name: true, currency: true } },
          },
        },
      },
    });
    return { ...user, organizationId: actor.organizationId, role: actor.role };
  }

  async logout(sessionId: string) {
    await this.db.session.deleteMany({ where: { id: sessionId } });
  }
}

@Injectable()
class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}
  async canActivate(context: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride(publicKey, [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const req = context.switchToHttp().getRequest<SessionRequest>();
    req.actor = await this.auth.authenticate(
      req.cookies?.[cookie],
      req.get("X-Organization-Id"),
    );
    return true;
  }
}

const authLimit = { default: { limit: 18, ttl: 60_000 } };
function cookieOptions() {
  return {
    httpOnly: true,
    secure: configuration().COOKIE_SECURE,
    sameSite: "lax" as const,
    path: "/",
  };
}
@ApiTags("Authentication")
@Controller("auth")
class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(authLimit)
  @Post("register")
  @BodyDoc(registrationSchema)
  async register(
    @Input(registrationSchema) input: z.output<typeof registrationSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, expiresAt } = await this.auth.register(input);
    res.cookie(cookie, token, { ...cookieOptions(), expires: expiresAt });
    return { authenticated: true };
  }

  @Public()
  @Throttle(authLimit)
  @Post("login")
  @HttpCode(200)
  @BodyDoc(loginSchema)
  async login(
    @Input(loginSchema) input: z.output<typeof loginSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, expiresAt } = await this.auth.login(input);
    res.cookie(cookie, token, { ...cookieOptions(), expires: expiresAt });
    return { authenticated: true };
  }

  @Get("me")
  me(@CurrentActor() actor: Actor) {
    return this.auth.me(actor);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @CurrentActor() actor: Actor,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(actor.sessionId);
    res.clearCookie(cookie, cookieOptions());
  }
}

@Module({
  controllers: [AuthController],
  providers: [AuthService, { provide: APP_GUARD, useClass: SessionGuard }],
  exports: [AuthService],
})
export class AuthModule {}
