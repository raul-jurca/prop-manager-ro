export function renderInviteEmail(data: { inviteUrl: string; organizationName: string }): {
  subject: string;
  html: string;
} {
  return {
    subject: `You've been invited to join ${data.organizationName} on StayManager`,
    html: `
      <p>You have been invited to join <strong>${data.organizationName}</strong> on StayManager.</p>
      <p><a href="${data.inviteUrl}">Accept your invitation</a></p>
      <p>If you weren't expecting this invitation, you can ignore this email.</p>
    `,
  };
}
