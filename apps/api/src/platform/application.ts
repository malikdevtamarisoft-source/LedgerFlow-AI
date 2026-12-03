import { randomUUID } from "node:crypto";
import {
  ConsoleLogger,
  ForbiddenException,
  Module,
  type INestApplication,
} from "@nestjs/common";
import { APP_GUARD, NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { AuthModule } from "../auth/auth";
import { AuditModule } from "../audit/audit";
import { OrganizationsModule } from "../organizations/organizations";
import { CustomersModule } from "../customers/customers";
import { InvoicesModule } from "../invoices/invoices";
import { PaymentsModule } from "../payments/payments";
import { DashboardModule } from "../dashboard/dashboard";
import { AssistantModule } from "../ai/ai";
import { HealthModule } from "../health/health";
import { DatabaseModule } from "./database";
import { configuration } from "./config";
import { ErrorFilter } from "./http";
import { apiDocument } from "./openapi";

@Module({
  imports: [
    DatabaseModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 240 }]),
    AuthModule,
    HealthModule,
    AuditModule,
    OrganizationsModule,
    CustomersModule,
    InvoicesModule,
    PaymentsModule,
    DashboardModule,
    AssistantModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class ApplicationModule {}

export function configureApplication(app: INestApplication) {
  const settings = configuration();
  app.setGlobalPrefix("api/v1");
  app.useGlobalFilters(new ErrorFilter());
  app.use(helmet());
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    res.setHeader("X-Request-Id", requestId);
    if (req.path.startsWith("/api/v1/"))
      res.setHeader("Cache-Control", "no-store");
    const safe = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (
      !safe &&
      (req.get("X-LedgerFlow-Request") !== "1" ||
        req.get("Sec-Fetch-Site") === "cross-site")
    ) {
      const error = new ForbiddenException(
        "Request did not pass CSRF validation.",
      );
      res.status(error.getStatus()).json({
        statusCode: error.getStatus(),
        message: error.message,
        requestId,
      });
      return;
    }
    next();
  });
  app.enableCors({
    origin: settings.WEB_ORIGIN,
    credentials: true,
    exposedHeaders: ["Content-Disposition", "X-Request-Id"],
  });
  SwaggerModule.setup("api-docs", app, () => apiDocument(app), {
    swaggerOptions: { supportedSubmitMethods: [], persistAuthorization: false },
  });
  return app;
}

export async function createApplication(quiet = false) {
  configuration();
  const app = await NestFactory.create(ApplicationModule, {
    logger: quiet ? false : new ConsoleLogger({ json: true }),
    cors: false,
  });
  return configureApplication(app);
}
