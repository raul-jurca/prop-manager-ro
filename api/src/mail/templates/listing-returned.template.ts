export function renderListingReturnedEmail(data: { listingTitle: string; reason: string }): {
  subject: string;
  html: string;
} {
  return {
    subject: `Listing "${data.listingTitle}" was returned for changes`,
    html: `
      <p>Your listing <strong>${data.listingTitle}</strong> was returned by the publishing manager.</p>
      <p><strong>Reason:</strong> ${data.reason}</p>
      <p>Please make the requested changes and resubmit for approval.</p>
    `,
  };
}
