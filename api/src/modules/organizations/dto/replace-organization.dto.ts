import { CreateOrganizationDto } from "./create-organization.dto";

/** PUT /api/organizations/:id — full replace, SYSTEM_ADMINISTRATOR only. Same shape as create. */
export class ReplaceOrganizationDto extends CreateOrganizationDto {}
