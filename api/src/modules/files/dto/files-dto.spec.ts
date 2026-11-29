import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { CommitDto } from "./commit.dto";
import { PresignUploadDto } from "./presign-upload.dto";

function failed<T extends object>(cls: new () => T, payload: unknown): string[] {
  const dto = plainToInstance(cls, payload);
  return validateSync(dto as object, { whitelist: true, forbidNonWhitelisted: true }).map(
    (e) => e.property,
  );
}

const upload = { kind: "photo", mimeType: "image/jpeg", sizeBytes: 10, fileName: "a.jpg" };

describe("files DTOs — ids that end up in object keys", () => {
  it.each(["cmabc123", "seed-listing-1", "a_b"])("accept %s", (id) => {
    expect(failed(PresignUploadDto, { ...upload, listingId: id, entityId: id })).toEqual([]);
    expect(failed(CommitDto, { key: "k", entity: "listing-photo", entityId: id })).toEqual([]);
  });

  it.each(["../org2", "a/b", "a.b", "", "x".repeat(65), "a b"])("reject %j", (id) => {
    expect(failed(PresignUploadDto, { ...upload, listingId: id, entityId: id })).toEqual([
      "listingId",
      "entityId",
    ]);
    expect(failed(CommitDto, { key: "k", entity: "avatar", entityId: id })).toEqual(["entityId"]);
  });

  it("accepts the branding-login-image commit entity", () => {
    expect(
      failed(CommitDto, { key: "k", entity: "branding-login-image", entityId: "org1" }),
    ).toEqual([]);
  });
});
