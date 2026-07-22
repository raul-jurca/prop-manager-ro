import { Role } from "@prisma/client";
import { IsIn } from "class-validator";

const ROLE_VALUES: Role[] = [
  "SYSTEM_ADMINISTRATOR",
  "ORG_ADMIN",
  "PUBLISHING_MANAGER",
  "AGENT",
  "OWNER",
  "DEVELOPER",
];

export class UpdateRoleDto {
  @IsIn(ROLE_VALUES)
  role!: Role;
}
