import { IsIn, IsOptional } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";

export class NotificationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(["0", "1"])
  unread?: string;
}
