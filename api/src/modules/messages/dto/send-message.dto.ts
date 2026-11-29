import { Transform } from "class-transformer";
import { IsString, Length } from "class-validator";
import { trim } from "../../../common/utils/trim";

export const MESSAGE_BODY_MAX = 4000;

export class SendMessageDto {
  /** Trimmed, 1..4000 characters. */
  @Transform(trim)
  @IsString()
  @Length(1, MESSAGE_BODY_MAX)
  body!: string;
}
