import { createHmac } from "node:crypto";
import {
  parseSignatureHeader,
  signSandboxPayload,
  verifySandboxSignature,
} from "./sandbox-signature";

const SECRET = "sandbox-test-secret-123";
const BODY = Buffer.from('{"events":[]}');
const T = 1_800_000_000;

describe("sandbox signature", () => {
  it("signSandboxPayload = HMAC-SHA256(secret, '<t>.<body>') in the t=,v1= header", () => {
    const expected = createHmac("sha256", SECRET).update(`${T}.${BODY.toString()}`).digest("hex");
    expect(signSandboxPayload(SECRET, BODY, T)).toBe(`t=${T},v1=${expected}`);
    expect(signSandboxPayload(SECRET, BODY.toString(), T)).toBe(`t=${T},v1=${expected}`);
  });

  describe("parseSignatureHeader", () => {
    it("reads t and v1 in any order, ignoring extra parts and spaces", () => {
      expect(parseSignatureHeader("v1=ABcd, t=12, v0=zz")).toEqual({
        timestamp: 12,
        signature: "abcd",
      });
    });

    it.each([undefined, "", "t=12", "v1=abcd", "t=abc,v1=abcd", "t=12,v1=xyz", "garbage"])(
      "returns null for %p",
      (header) => {
        expect(parseSignatureHeader(header)).toBeNull();
      },
    );
  });

  describe("verifySandboxSignature", () => {
    const header = signSandboxPayload(SECRET, BODY, T);

    it("accepts a fresh, correctly signed body", () => {
      expect(verifySandboxSignature(SECRET, BODY, header, T)).toBe(true);
      expect(verifySandboxSignature(SECRET, BODY, header, T + 300)).toBe(true);
      expect(verifySandboxSignature(SECRET, BODY, header, T - 300)).toBe(true);
    });

    it("rejects a timestamp outside the 300 s window", () => {
      expect(verifySandboxSignature(SECRET, BODY, header, T + 301)).toBe(false);
      expect(verifySandboxSignature(SECRET, BODY, header, T - 301)).toBe(false);
    });

    it("rejects another secret, a tampered body or a missing header", () => {
      expect(verifySandboxSignature("another-secret-123456", BODY, header, T)).toBe(false);
      expect(verifySandboxSignature(SECRET, Buffer.from('{"events":[1]}'), header, T)).toBe(false);
      expect(verifySandboxSignature(SECRET, BODY, undefined, T)).toBe(false);
    });

    it("rejects a signature of another length without throwing", () => {
      expect(() => verifySandboxSignature(SECRET, BODY, `t=${T},v1=abcd`, T)).not.toThrow();
      expect(verifySandboxSignature(SECRET, BODY, `t=${T},v1=abcd`, T)).toBe(false);
    });
  });
});
