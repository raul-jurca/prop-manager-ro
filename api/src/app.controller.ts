import { Controller, Get } from "@nestjs/common";
import { AppService, HealthStatus } from "./app.service";

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Liveness probe — resolves to GET /api/health once the global prefix applies.
  // This is scaffold-only; no business routes are implemented yet.
  @Get("health")
  getHealth(): HealthStatus {
    return this.appService.getHealth();
  }
}
