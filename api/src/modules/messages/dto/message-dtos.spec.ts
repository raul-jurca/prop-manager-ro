import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { MessagesQueryDto } from "./messages-query.dto";
import { SendMessageDto } from "./send-message.dto";
import { StartThreadDto } from "./start-thread.dto";
import { ThreadsQueryDto } from "./threads-query.dto";

async function errorFields<T extends object>(cls: new () => T, plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((e) => e.property).sort();
}

describe("SendMessageDto", () => {
  it("trims the body", async () => {
    const dto = plainToInstance(SendMessageDto, { body: "  Hi there  " });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.body).toBe("Hi there");
  });

  it("rejects a blank body after trim, a missing body and > 4000 chars", async () => {
    expect(await errorFields(SendMessageDto, { body: "   " })).toEqual(["body"]);
    expect(await errorFields(SendMessageDto, {})).toEqual(["body"]);
    expect(await errorFields(SendMessageDto, { body: "x".repeat(4001) })).toEqual(["body"]);
    expect(await errorFields(SendMessageDto, { body: "x".repeat(4000) })).toEqual([]);
  });
});

describe("StartThreadDto", () => {
  it("accepts a minimal body and every optional field", async () => {
    expect(await errorFields(StartThreadDto, { propertyId: "p1", body: "Hi" })).toEqual([]);
    const dto = plainToInstance(StartThreadDto, {
      propertyId: "p1",
      recipientId: "u2",
      subject: "  Keys  ",
      body: " Hi ",
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto).toMatchObject({ subject: "Keys", body: "Hi" });
  });

  it("rejects a missing property, a blank body / subject and unknown fields", async () => {
    expect(
      await errorFields(StartThreadDto, { body: " ", subject: " ", recipientId: "", extra: 1 }),
    ).toEqual(["body", "extra", "propertyId", "recipientId", "subject"]);
  });
});

describe("paging DTOs", () => {
  it("defaults messages to 50 per page and clamps to 100", () => {
    expect(plainToInstance(MessagesQueryDto, {}).limitValue).toBe(50);
    expect(plainToInstance(MessagesQueryDto, { limit: "500" }).limitValue).toBe(100);
    expect(plainToInstance(MessagesQueryDto, { page: "3", limit: "10" }).skip).toBe(20);
  });

  it("threads keep the default limit 20 and accept propertyId only", async () => {
    expect(plainToInstance(ThreadsQueryDto, {}).limitValue).toBe(20);
    expect(await errorFields(ThreadsQueryDto, { propertyId: "p1" })).toEqual([]);
    expect(await errorFields(ThreadsQueryDto, { organizationId: "o1" })).toEqual([
      "organizationId",
    ]);
  });
});
