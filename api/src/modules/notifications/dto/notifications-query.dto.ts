import { NotificationType } from "@prisma/client";
import { Transform } from "class-transformer";
import { IsIn, IsOptional, ValidationArguments, registerDecorator } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";

const NOTIFICATION_TYPES = Object.values(NotificationType);

/**
 * `?type=A,B` → `["A", "B"]` (blank segments dropped); an empty list (`type=`) → no filter.
 * Non-strings (a repeated `type` param arrives as an array) pass through to be validated.
 */
function splitCommaList({ value }: { value: unknown }): unknown {
  if (typeof value !== "string") {
    return value;
  }
  const parts = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts : undefined;
}

/** Fails when this property is `"1"` and so is `other` (e.g. `read=1&unread=1`). */
function NotBothSet(other: keyof NotificationsQueryDto): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: "notBothSet",
      target: target.constructor,
      propertyName: String(propertyName),
      constraints: [other],
      options: { message: `${String(propertyName)}=1 and ${other}=1 cannot be combined` },
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const dto = args.object as NotificationsQueryDto;
          return !(value === "1" && dto[other] === "1");
        },
      },
    });
  };
}

export class NotificationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(["0", "1"])
  unread?: string;

  /** `read=1` → only read rows. Combining it with `unread=1` is a 400 VALIDATION_ERROR. */
  @IsOptional()
  @IsIn(["0", "1"])
  @NotBothSet("unread")
  read?: string;

  /** Comma-separated `NotificationType` list, e.g. `type=LISTING_RETURNED,GENERIC`. */
  @IsOptional()
  @Transform(splitCommaList)
  @IsIn(NOTIFICATION_TYPES, { each: true })
  type?: NotificationType[];
}
