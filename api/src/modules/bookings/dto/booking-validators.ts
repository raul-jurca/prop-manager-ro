import { ValidationArguments, registerDecorator } from "class-validator";
import { parseDateOnly } from "../../../common/utils/date-only";
import { isDateOnly, stayError } from "../bookings.util";

/** class-transformer `@Transform` that trims string input (other types pass through). */
export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? value.trim() : value;

/** A strict "YYYY-MM-DD" calendar day. */
export function IsDateOnly(): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: "isDateOnly",
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: `${String(propertyName)} must be a YYYY-MM-DD date` },
      validator: { validate: (value: unknown): boolean => isDateOnly(value) },
    });
  };
}

/**
 * The decorated check-out must be after the `checkInField` day and at most MAX_NIGHTS later.
 * Skipped when either side is missing or malformed (IsDateOnly reports those).
 */
export function IsStayEnd(checkInField: string): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: "isStayEnd",
      target: target.constructor,
      propertyName: String(propertyName),
      constraints: [checkInField],
      validator: {
        validate(value: unknown, args: ValidationArguments): boolean {
          const checkIn: unknown = (args.object as Record<string, unknown>)[checkInField];
          if (!isDateOnly(value) || !isDateOnly(checkIn)) {
            return true;
          }
          return stayError(parseDateOnly(checkIn), parseDateOnly(value)) === null;
        },
        defaultMessage(args: ValidationArguments): string {
          const checkIn = (args.object as Record<string, unknown>)[checkInField] as string;
          return (
            stayError(parseDateOnly(checkIn), parseDateOnly(args.value as string)) ?? "invalid stay"
          );
        },
      },
    });
  };
}
