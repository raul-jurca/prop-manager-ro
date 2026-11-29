/** class-transformer `@Transform` that trims string input (other types pass through). */
export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === "string" ? value.trim() : value;
