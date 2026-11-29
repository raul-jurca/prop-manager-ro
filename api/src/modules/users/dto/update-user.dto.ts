import { MfaMethod } from "@prisma/client";
import { Transform } from "class-transformer";
import { IsIn, IsOptional, IsString, Length, MaxLength, ValidateIf } from "class-validator";

const MFA_VALUES: MfaMethod[] = ["email", "phone"];

/**
 * Profile edit for `PATCH /users/:id`. Email, role, status and organization are not
 * editable here (role keeps `PATCH /users/:id/role`).
 */
export class UpdateUserDto {
  @ValidateIf((o: UpdateUserDto) => o.name !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(1, 200)
  name?: string;

  /** `null` (or a blank string) clears the phone number. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === "string" ? value.trim() || null : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @ValidateIf((o: UpdateUserDto) => o.mfaMethod !== undefined)
  @IsIn(MFA_VALUES)
  mfaMethod?: MfaMethod;
}
