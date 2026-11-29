import { Exclude, Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString } from "class-validator";

/**
 * Shared list paging. The derived getters are `@Exclude`d from plainToInstance: a query key such
 * as `?skip=5` would otherwise be assigned to a getter-only property and throw (a 500) instead
 * of being ignored.
 */
export class PaginationQueryDto {
  /** Page size when `limit` is absent; subclasses override it (static: never a query key). */
  static readonly DEFAULT_LIMIT: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  limit?: number;

  @IsOptional()
  @IsString()
  sort?: string;

  @IsOptional()
  @IsIn(["asc", "desc"])
  order?: "asc" | "desc";

  @IsOptional()
  @IsString()
  envelope?: string;

  @Exclude({ toClassOnly: true })
  get pageValue(): number {
    return Math.max(1, this.page ?? 1);
  }

  @Exclude({ toClassOnly: true })
  get limitValue(): number {
    const { DEFAULT_LIMIT } = this.constructor as typeof PaginationQueryDto;
    return Math.min(100, Math.max(1, this.limit ?? DEFAULT_LIMIT));
  }

  @Exclude({ toClassOnly: true })
  get skip(): number {
    return (this.pageValue - 1) * this.limitValue;
  }

  @Exclude({ toClassOnly: true })
  get wantsEnvelope(): boolean {
    return this.envelope === "1" || this.envelope === "true";
  }
}
