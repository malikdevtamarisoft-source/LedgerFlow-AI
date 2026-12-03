import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Public } from "../auth/auth";
import { Database } from "../platform/database";

@ApiTags("Health")
@Public()
@Controller("health")
class HealthController {
  constructor(private readonly db: Database) {}
  @Get("live")
  live() {
    return { status: "ok" };
  }
  @Get("ready")
  async ready() {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException("Database is unavailable.");
    }
    return { status: "ok" };
  }
}
@Module({ controllers: [HealthController] })
export class HealthModule {}
