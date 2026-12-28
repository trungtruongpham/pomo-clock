import { describe, expect, it } from "vitest";
import { evidenceFileError, evidenceFilePath, MAX_FILE_BYTES } from "./evidence-file";

describe("evidenceFileError", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "application/pdf"])(
    "accepts %s",
    (type) => expect(evidenceFileError({ type, size: 1 })).toBeNull()
  );

  it.each(["image/heic", "image/svg+xml", "text/html", "", "constructor"])(
    "refuses %j",
    (type) => expect(evidenceFileError({ type, size: 1 })).toMatch(/JPEG/)
  );

  it("accepts exactly 10 MB and refuses one byte more", () => {
    const type = "application/pdf";
    expect(evidenceFileError({ type, size: MAX_FILE_BYTES })).toBeNull();
    expect(evidenceFileError({ type, size: MAX_FILE_BYTES + 1 })).toMatch(/10 MB/);
  });

  it("refuses an empty file", () => {
    expect(evidenceFileError({ type: "image/png", size: 0 })).toMatch(/empty/);
  });
});

describe("evidenceFilePath", () => {
  it.each([
    ["../../etc/passwd.png", "image/jpeg", "jpg"],
    ["exam.pdf.exe", "application/pdf", "pdf"],
    ["ảnh chụp / 100%?.webp", "image/webp", "webp"],
  ])("ignores the file name %j", (name, type, extension) => {
    const file = new File(["x"], name, { type });
    expect(evidenceFilePath("user", "goal", file.type)).toMatch(
      new RegExp(`^user/goal/[0-9a-f-]{36}\\.${extension}$`)
    );
  });

  it("never repeats a path", () => {
    const path = () => evidenceFilePath("user", "goal", "image/png");
    expect(path()).not.toBe(path());
  });
});
