export function renderPasswordResetEmail(data: { resetUrl: string }): {
  subject: string;
  html: string;
} {
  return {
    subject: "Reset your StayManager password",
    html: `
      <p>We received a request to reset your StayManager password.</p>
      <p><a href="${data.resetUrl}">Reset your password</a></p>
      <p>This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
    `,
  };
}
