/** BullMQ queue that drives OTA channel synchronisation. */
export const OTA_SYNC_QUEUE = "ota-sync";
/** Job name added to the OTA_SYNC_QUEUE. */
export const OTA_SYNC_JOB = "sync";
/**
 * Upper bound for adding a publish job. The BullMQ connection retries forever while Redis is
 * down (`maxRetriesPerRequest: null`), so an unbounded `queue.add` would hang the request that
 * moved the listing to LIVE.
 */
export const OTA_ENQUEUE_TIMEOUT_MS = 5000;
