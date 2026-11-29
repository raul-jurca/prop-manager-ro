import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { CaslAbilityFactory } from "./common/casl/casl-ability.factory";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { AbilityGuard } from "./common/guards/ability.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { AuditInterceptor } from "./common/interceptors/audit.interceptor";
import { EnvelopeInterceptor } from "./common/interceptors/envelope.interceptor";
import { TenantInterceptor } from "./common/interceptors/tenant.interceptor";
import { validateEnv } from "./config/env.validation";
import { ApprovalsModule } from "./modules/approvals/approvals.module";
import { AuditModule } from "./modules/audit/audit.module";
import { AuthModule } from "./modules/auth/auth.module";
import { BookingsModule } from "./modules/bookings/bookings.module";
import { BrandingModule } from "./modules/branding/branding.module";
import { FilesModule } from "./modules/files/files.module";
import { JwtAccessGuard } from "./modules/auth/guards/jwt-access.guard";
import { ListingsModule } from "./modules/listings/listings.module";
import { MessagesModule } from "./modules/messages/messages.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { OrganizationsModule } from "./modules/organizations/organizations.module";
import { OtaModule } from "./modules/ota/ota.module";
import { PropertiesModule } from "./modules/properties/properties.module";
import { RealtimeModule } from "./modules/realtime/realtime.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { SessionsModule } from "./modules/sessions/sessions.module";
import { UsersModule } from "./modules/users/users.module";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    AuthModule,
    RealtimeModule,
    FilesModule,
    OrganizationsModule,
    UsersModule,
    PropertiesModule,
    NotificationsModule,
    ListingsModule,
    ApprovalsModule,
    OtaModule,
    BrandingModule,
    SessionsModule,
    ReportsModule,
    BookingsModule,
    MessagesModule,
    AuditModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    CaslAbilityFactory,
    // Guard order (registration order): authenticate → role → ability.
    { provide: APP_GUARD, useClass: JwtAccessGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AbilityGuard },
    // Interceptor order: tenant context first, then audit, then envelope.
    { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
