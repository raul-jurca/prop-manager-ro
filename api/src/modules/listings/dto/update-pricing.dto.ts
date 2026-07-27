import { IsInt, IsOptional, IsString, Min } from "class-validator";

export class UpdatePricingDto {
  @IsInt()
  @Min(0)
  minPrice!: number;

  @IsInt()
  @Min(0)
  defaultPrice!: number;

  @IsInt()
  @Min(0)
  cleaningFee!: number;

  @IsInt()
  @Min(0)
  cityTax!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  weekendUplift?: number;

  @IsOptional()
  @IsString()
  currency?: string;
}
