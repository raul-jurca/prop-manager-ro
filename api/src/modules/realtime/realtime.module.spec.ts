import { ConfigModule } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { RealtimeModule } from "./realtime.module";
import { RealtimeService } from "./realtime.service";

describe("RealtimeModule", () => {
  it("compiles and exposes RealtimeService for DI", async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }), RealtimeModule],
    }).compile();

    expect(moduleRef.get(RealtimeService)).toBeInstanceOf(RealtimeService);
  });
});
