import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Resend } from "resend";
import { renderInviteEmail } from "./templates/invite.template";
import { renderListingReturnedEmail } from "./templates/listing-returned.template";
import { renderPasswordResetEmail } from "./templates/password-reset.template";

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly from: string;
  private readonly client: Resend | null;

  constructor(private readonly config: ConfigService) {
    this.from = this.config.getOrThrow<string>("RESEND_FROM_EMAIL");
    const apiKey = this.config.get<string>("RESEND_API_KEY");
    const isProduction = this.config.get<string>("NODE_ENV") === "production";
    this.client = isProduction && apiKey ? new Resend(apiKey) : null;
  }

  async sendInvite(
    to: string,
    data: { inviteUrl: string; organizationName: string },
  ): Promise<void> {
    const { subject, html } = renderInviteEmail(data);
    await this.dispatch(to, subject, html);
  }

  async sendPasswordReset(to: string, data: { resetUrl: string }): Promise<void> {
    const { subject, html } = renderPasswordResetEmail(data);
    await this.dispatch(to, subject, html);
  }

  async sendListingReturned(
    to: string,
    data: { listingTitle: string; reason: string },
  ): Promise<void> {
    const { subject, html } = renderListingReturnedEmail(data);
    await this.dispatch(to, subject, html);
  }

  private async dispatch(to: string, subject: string, html: string): Promise<void> {
    if (!this.client) {
      this.logger.log(`Email suppressed (dev/test) → to=${to} subject="${subject}"`);
      return;
    }
    await this.client.emails.send({ from: this.from, to, subject, html });
  }
}
