import { MongoAbility } from "@casl/ability";

export type Action = "manage" | "create" | "read" | "update" | "delete";

export type AppSubjects =
  | "Organization"
  | "User"
  | "Property"
  | "Listing"
  | "TenantBranding"
  | "AuditLog"
  | "Report"
  | "UserSession"
  | "OtaSync"
  | "Notification"
  | "Booking"
  | "MessageThread"
  | "all";

export type AppAbility = MongoAbility<[Action, AppSubjects]>;

export interface RequiredRule {
  action: Action;
  subject: AppSubjects;
}
