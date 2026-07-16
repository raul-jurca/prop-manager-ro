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
        break;

      case "PUBLISHING_MANAGER":
        can("read", "Property");
        can("read", "Listing");
        can("update", "Listing");
        can("manage", "OtaSync");
        can("read", "TenantBranding");
        can("read", "Notification");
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
        break;

      case "OWNER":
        can("read", "Property");
        can("create", "Property");
        can("update", "Property");
        can("read", "Listing");
        can("read", "Report");
        can("read", "TenantBranding");
        can("read", "Notification");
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
