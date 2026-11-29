import { AbilityBuilder, createMongoAbility } from "@casl/ability";
import { Injectable } from "@nestjs/common";
import { AccessTokenPayload } from "../../modules/auth/auth.types";
import { AppAbility } from "./ability.types";

@Injectable()
export class CaslAbilityFactory {
  createForUser(user: AccessTokenPayload): AppAbility {
    const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

    // SINGLE SOURCE OF TRUTH for abilities. This table reconciles CLAUDE.md §6
    // (the CASL role→ability description) with §3 (per-endpoint role lists). Where
    // the two differ, §3's endpoint access wins — otherwise a role that §3 says may
    // call an endpoint would be blocked by a stricter CASL rule. Concretely: §3 lets
    // AGENT and OWNER POST/PATCH properties and lets all authenticated roles GET
    // properties/listings/branding, so those reads/writes are granted here even though
    // §6's prose calls OWNER "read-only". Module code MUST NOT re-edit this factory.
    // Deliberate extension (step 5, docs/plans/2026-11-29-step-5-bookings-messages.md
    // decision 3): Booking (staff manage, AGENT/OWNER read) and MessageThread (every
    // org role except DEVELOPER manages its own threads) were added here.
    switch (user.role) {
      case "SYSTEM_ADMINISTRATOR":
        can("manage", "all");
        break;

      case "ORG_ADMIN":
        can("manage", "Organization");
        can("manage", "User");
        can("manage", "Property");
        can("manage", "Listing");
        can("manage", "TenantBranding");
        can("read", "AuditLog");
        can("read", "Report");
        can("read", "Notification");
        can("manage", "Booking");
        can("manage", "MessageThread");
        break;

      case "PUBLISHING_MANAGER":
        can("read", "Property");
        can("read", "Listing");
        can("update", "Listing");
        can("manage", "OtaSync");
        can("read", "TenantBranding");
        can("read", "Notification");
        can("manage", "Booking");
        can("manage", "MessageThread");
        break;

      case "AGENT":
        can("read", "Property");
        can("create", "Property");
        can("update", "Property");
        can("read", "Listing");
        can("create", "Listing");
        can("update", "Listing");
        can("read", "TenantBranding");
        can("read", "Notification");
        can("read", "Booking");
        can("manage", "MessageThread");
        break;

      case "OWNER":
        can("read", "Property");
        can("create", "Property");
        can("update", "Property");
        can("read", "Listing");
        can("read", "Report");
        can("read", "TenantBranding");
        can("read", "Notification");
        can("read", "Booking");
        can("manage", "MessageThread");
        break;

      case "DEVELOPER":
        can("read", "Property");
        can("read", "Listing");
        can("read", "AuditLog");
        can("read", "TenantBranding");
        can("read", "Notification");
        break;
    }

    return build();
  }
}
