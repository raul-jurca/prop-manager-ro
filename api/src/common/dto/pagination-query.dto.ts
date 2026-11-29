import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString } from "class-validator";

export class PaginationQueryDto {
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

  get pageValue(): number {
    return Math.max(1, this.page ?? 1);
  }

  get limitValue(): number {
    return Math.min(100, Math.max(1, this.limit ?? 20));
  }

  get skip(): number {
    return (this.pageValue - 1) * this.limitValue;
  }

  get wantsEnvelope(): boolean {
    return this.envelope === "1" || this.envelope === "true";
  }
}
