import {
  BadRequestException,
  Body,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  Param,
  PipeTransform,
  Query,
} from "@nestjs/common";
import type { ArgumentsHost } from "@nestjs/common";
import { ApiBody } from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { z } from "zod";

class SchemaPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown): unknown {
    const result = this.schema.safeParse(value);
    if (!result.success)
      throw new BadRequestException({
        message: "Check the submitted fields.",
        details: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    return result.data;
  }
}

export const Input = (schema: z.ZodType) => Body(new SchemaPipe(schema));
export const Filters = (schema: z.ZodType) => Query(new SchemaPipe(schema));
export const Id = (name = "id") => Param(name, new SchemaPipe(z.uuid()));
export const BodyDoc = (schema: z.ZodType) =>
  ApiBody({
    schema: z.toJSONSchema(schema, {
      io: "input",
      target: "openapi-3.0",
      unrepresentable: "any",
    }) as SchemaObject,
  });
export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PageFilters = z.output<typeof pagination>;
export const offset = (page: PageFilters) => ({
  skip: (page.page - 1) * page.limit,
  take: page.limit,
});
export const pageOf = <T>(items: T[], total: number, page: PageFilters) => ({
  items,
  total,
  ...page,
});

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "The request could not be completed.";
    let details: unknown;
    if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse();
      if (typeof body === "string") message = body;
      else if ("message" in body && typeof body.message === "string")
        message = body.message;
      if (typeof body === "object" && "details" in body) details = body.details;
    } else if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      status = HttpStatus.CONFLICT;
      message = "A record with these details already exists.";
    } else if (
      error instanceof SyntaxError &&
      "status" in error &&
      error.status === 400
    ) {
      status = HttpStatus.BAD_REQUEST;
      message = "Invalid JSON body.";
    } else {
      this.logger.error({
        event: "request_failed",
        method: req.method,
        requestId: res.getHeader("X-Request-Id"),
        errorType: error instanceof Error ? error.constructor.name : "Unknown",
      });
    }
    res.status(status).json({
      statusCode: status,
      message,
      ...(details ? { details } : {}),
      requestId: res.getHeader("X-Request-Id"),
    });
  }
}
