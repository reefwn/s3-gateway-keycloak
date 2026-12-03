// @vitest-environment node

import { describe, expect, it } from "vitest";

import { genericErrorResponse } from "@/lib/http/route";
import { InvalidRelativeObjectNameError } from "@/lib/objects/keys";
import { InvalidArchiveSelectionError, ObjectAlreadyExistsError, PreviewNotSupportedError } from "@/lib/s3/service";

describe("genericErrorResponse", () => {
  it("maps unsupported previews to a no-store generic 415 response", async () => {
    const response = genericErrorResponse(new PreviewNotSupportedError());

    expect(response.status).toBe(415);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ error: "Preview is not supported for this object" });
  });

  it("maps invalid selected archives to a no-store generic 400 response", async () => {
    const response = genericErrorResponse(new InvalidArchiveSelectionError());

    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ error: "Select one or more unique objects" });
  });

  it("maps an existing object conflict to a no-store 409 response", async () => {
    const response = genericErrorResponse(new ObjectAlreadyExistsError());

    expect(response.status).toBe(409);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      error: "An object with this key already exists. Confirm overwrite to replace it.",
    });
  });

  it("maps an empty upload name to a no-store 400 response", async () => {
    const response = genericErrorResponse(new InvalidRelativeObjectNameError());

    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ error: "Object name cannot be empty" });
  });
});
