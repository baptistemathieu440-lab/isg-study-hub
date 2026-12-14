import { describe, expect, it, beforeAll } from "vitest";

beforeAll(() => {
  process.env.TOKEN_ENCRYPTION_KEY = "cle-de-test-suffisamment-longue-0123456789";
});

describe("chiffrement des jetons Google", () => {
  it("chiffre puis déchiffre, avec un IV différent à chaque fois", async () => {
    const { encryptSecret, decryptSecret } = await import("@/lib/google/crypto");
    const a = encryptSecret("1//refresh-token");
    const b = encryptSecret("1//refresh-token");
    expect(a).not.toBe(b);
    expect(a).not.toContain("refresh-token");
    expect(decryptSecret(a)).toBe("1//refresh-token");
  });
  it("rejette un jeton altéré", async () => {
    const { encryptSecret, decryptSecret } = await import("@/lib/google/crypto");
    const parts = encryptSecret("secret").split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "B" : "A") + parts[3].slice(-1);
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });
});
