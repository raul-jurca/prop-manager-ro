import { Global, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { PrismaService } from "../../prisma/prisma.service";
import { RealtimeModule } from "./realtime.module";
import { RealtimeService } from "./realtime.service";

/** Stands in for the global PrismaModule (SessionService, used by WsJwtGuard, injects PrismaService). */
@Global()
@Module({ providers: [{ provide: PrismaService, useValue: {} }], exports: [PrismaService] })
class PrismaStubModule {}

describe("RealtimeModule", () => {
  it("compiles and exposes RealtimeService for DI", async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaStubModule,
        RealtimeModule,
      ],
    }).compile();

    expect(moduleRef.get(RealtimeService)).toBeInstanceOf(RealtimeService);
  });
});
