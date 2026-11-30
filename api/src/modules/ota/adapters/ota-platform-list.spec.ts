import { isOtaPlatform, splitPlatformList } from "./ota-platform-list";

describe("ota-platform-list", () => {
  it("splitPlatformList trims entries and drops blanks", () => {
    expect(splitPlatformList(" VRBO, ,Airbnb ")).toEqual(["VRBO", "Airbnb"]);
    expect(splitPlatformList("")).toEqual([]);
    expect(splitPlatformList(undefined)).toEqual([]);
  });

  it("isOtaPlatform accepts exact enum values only", () => {
    expect(["Booking", "Airbnb", "VRBO", "Expedia"].every(isOtaPlatform)).toBe(true);
    expect(isOtaPlatform("airbnb")).toBe(false);
    expect(isOtaPlatform("Trivago")).toBe(false);
  });
});
