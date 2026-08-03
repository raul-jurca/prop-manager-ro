import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateBrandingDto } from "./update-branding.dto";

describe("UpdateBrandingDto", () => {
  it("accepts an empty body (no-op patch)", async () => {
    const dto = plainToInstance(UpdateBrandingDto, {});
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("accepts a full valid partial update", async () => {
    const dto = plainToInstance(UpdateBrandingDto, {
      slug: "vila-oana-2",
      organizationName: "Vila Oana SRL",
      logoUrl: "https://cdn.example.com/logo.png",
      logoAltText: "Vila Oana logo",
      loginImageUrl: "https://cdn.example.com/login.jpg",
      loginImageAlt: "Villa exterior",
      tagline: "Premium villa experiences.",
      primaryColor: "#4F46E5",
      faviconUrl: null,
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects an uppercase or invalid slug", async () => {
    const dto = plainToInstance(UpdateBrandingDto, { slug: "Vila_Oana!" });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe("slug");
  });

  it("rejects a non-hex primaryColor", async () => {
    const dto = plainToInstance(UpdateBrandingDto, { primaryColor: "blue" });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe("primaryColor");
  });

  it("rejects an explicit null for a required-string field (loginImageUrl)", async () => {
    const dto = plainToInstance(UpdateBrandingDto, { loginImageUrl: null });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].property).toBe("loginImageUrl");
  });

  it("accepts an explicit null for logoUrl (clears the logo)", async () => {
    const dto = plainToInstance(UpdateBrandingDto, { logoUrl: null });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects a malformed URL for logoUrl", async () => {
    const dto = plainToInstance(UpdateBrandingDto, { logoUrl: "not-a-url" });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});
