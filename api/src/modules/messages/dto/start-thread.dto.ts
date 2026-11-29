import { Transform } from "class-transformer";
import { IsNotEmpty, IsOptional, IsString, Length } from "class-validator";
import { trim } from "../../../common/utils/trim";
import { SendMessageDto } from "./send-message.dto";

/** `body` (trimmed, 1..4000) is inherited from SendMessageDto. */
export class StartThreadDto extends SendMessageDto {
  @IsString()
  @IsNotEmpty()
  propertyId!: string;

  /** Defaults to the property's owner (or, for an OWNER caller, its latest listing's agent). */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  recipientId?: string;

  /** Only used when a new thread is created; defaults to the property name. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  subject?: string;
}
