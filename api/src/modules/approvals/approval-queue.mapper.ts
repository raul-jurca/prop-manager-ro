import { ListingResponse, toListingResponse, toPersonName } from "../listings/listing.mapper";
import { ApprovalQueueRow } from "./approvals.repository";

/** GET /api/approvals/queue item: the standard listing shape plus the fields the queue displays. */
export interface ApprovalQueueItem extends ListingResponse {
  agent_name: string;
  property: {
    id: string;
    name: string;
    city: string;
    thumbnail_url: string;
  };
}

export function toApprovalQueueItem(row: ApprovalQueueRow): ApprovalQueueItem {
  return {
    ...toListingResponse(row),
    agent_name: toPersonName(row.assignedAgent),
    property: {
      id: row.property.id,
      name: row.property.name,
      city: row.property.city,
      thumbnail_url: row.property.thumbnailUrl,
    },
  };
}
