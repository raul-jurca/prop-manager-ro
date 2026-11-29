import { Controller, Get } from "@nestjs/common";
import { Public } from "./common/decorators/public.decorator";
import { AppService, HealthStatus } from "./app.service";

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Liveness probe — resolves to GET /api/health once the global prefix applies.
  // @Public() so the global JwtAccessGuard doesn't require a token for health checks.
  @Public()
  @Get("health")
  getHealth(): HealthStatus {
    return this.appService.getHealth();
  }
}
