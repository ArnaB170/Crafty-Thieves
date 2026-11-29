import { describe, expect, it } from "vitest";
import { classifyGeminiError, hasNonTextInput, suggestedApiVersion } from "@/lib/gemini";

describe("hasNonTextInput", () => {
  it("returns false for plain strings and text-only arrays", () => {
    expect(hasNonTextInput("Summarize this project.")).toBe(false);
    expect(hasNonTextInput([{ type: "text", text: "Hello" }])).toBe(false);
  });

  it("returns true when input includes a document or image block", () => {
    expect(
      hasNonTextInput([
        { type: "text", text: "Transcribe." },
        { type: "document", data: "JVBERi0=", mime_type: "application/pdf" },
      ])
    ).toBe(true);
    expect(
      hasNonTextInput([
        { type: "text", text: "Assess." },
        { type: "image", data: "/9j/4AA=", mime_type: "image/jpeg" },
      ])
    ).toBe(true);
  });
});

describe("suggestedApiVersion", () => {
  it("extracts v1beta or v1alpha when v1 rejects a multimodal field", () => {
    expect(
      suggestedApiVersion(
        new Error("400 The value 'image' is not supported for 'input[1].type' in v1, it is available in v1beta"),
        undefined
      )
    ).toBe("v1beta");
    expect(
      suggestedApiVersion(
        new Error("400 The value 'document' is not supported for 'input[1].type' in v1beta, it is available in v1alpha"),
        "v1beta"
      )
    ).toBe("v1alpha");
  });

  it("prefers v1beta when both v1beta and v1alpha are listed", () => {
    expect(
      suggestedApiVersion(
        new Error("400 Not supported in v1, it is available in v1alpha, v1beta."),
        undefined
      )
    ).toBe("v1beta");
  });

  it("returns null when already using the suggested version or no version is mentioned", () => {
    expect(
      suggestedApiVersion(new Error("400 Invalid JSON schema"), undefined)
    ).toBeNull();
    expect(
      suggestedApiVersion(new Error("400 Available in v1beta only"), "v1beta")
    ).toBeNull();
  });
});

describe("classifyGeminiError", () => {
  it("treats 400 and 503 as bad_request and busy respectively", () => {
    expect(classifyGeminiError(Object.assign(new Error("400 Bad Request"), { status: 400 }))).toBe("bad_request");
    expect(classifyGeminiError(Object.assign(new Error("503 Service Unavailable"), { status: 503 }))).toBe("busy");
  });
});
