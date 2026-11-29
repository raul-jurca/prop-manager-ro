import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";

/** Message paging: default limit 50 (clamped 1..100 like every list). */
export class MessagesQueryDto extends PaginationQueryDto {
  static override readonly DEFAULT_LIMIT = 50;
}
