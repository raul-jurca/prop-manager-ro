import { ListingStatus } from "@prisma/client";
import { IsEnum, IsOptional, IsString } from "class-validator";

const STATUSES: ListingStatus[] = [
  "DRAFT",
  "IN_PROGRESS",
  "READY_FOR_APPROVAL",
  "PENDING_APPROVAL",
  "APPROVED",
  "LIVE",
  "RETURNED_TO_AGENT",
  "SUSPENDED",
  "ARCHIVED",
];

export class TransitionListingDto {
  @IsEnum(Object.fromEntries(STATUSES.map((s) => [s, s])))
  status!: ListingStatus;

  @IsOptional()
  @IsString()
  reason?: string;
}
