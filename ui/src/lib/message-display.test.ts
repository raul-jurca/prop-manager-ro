import { describe, expect, it } from "vitest";
import { avatarColor, counterpart, messagePreview } from "@/lib/message-display";
import type { MessageThread } from "@/types/message.types";

const thread = {
  participants: [
    { id: "me", name: "Me", initials: "ME", role: "OWNER" },
    { id: "them", name: "Them", initials: "TH", role: "AGENT" },
  ],
} as MessageThread;

describe("message-display", () => {
  it("counterpart is the other participant", () => {
    expect(counterpart(thread, "me")?.id).toBe("them");
    expect(counterpart(thread, "them")?.id).toBe("me");
    expect(
      counterpart({ ...thread, participants: [thread.participants[0]] }, "me"),
    ).toBeUndefined();
  });

  it("avatarColor is stable per id and a bg- class", () => {
    expect(avatarColor("user-agent")).toBe(avatarColor("user-agent"));
    expect(avatarColor("user-agent")).toMatch(/^bg-[a-z]+-500$/);
    const colors = new Set(["a", "b", "c", "d", "e", "f"].map(avatarColor));
    expect(colors.size).toBeGreaterThan(1);
  });

  it("messagePreview collapses whitespace and truncates with an ellipsis", () => {
    expect(messagePreview("  Hello \n world ")).toBe("Hello world");
    expect(messagePreview("x".repeat(60))).toBe("x".repeat(60));
    const long = messagePreview("word ".repeat(20), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith("…")).toBe(true);
  });
});
