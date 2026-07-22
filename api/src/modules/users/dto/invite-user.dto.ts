import { Role } from "@prisma/client";
import { IsEmail, IsIn, IsString, MinLength } from "class-validator";

const ROLE_VALUES: Role[] = [
  "SYSTEM_ADMINISTRATOR",
  "ORG_ADMIN",
  "PUBLISHING_MANAGER",
  "AGENT",
  "OWNER",
  "DEVELOPER",
];

export class InviteUserDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsEmail()
  email!: string;

  @IsIn(ROLE_VALUES)
  role!: Role;

  @IsString()
  @MinLength(1)
  organization_id!: string;
}
