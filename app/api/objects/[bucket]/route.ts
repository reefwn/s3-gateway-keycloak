import { Readable } from "node:stream";

import { auditRepository } from "@/db/audit";
import { getCurrentActor, requireCapability } from "@/lib/auth/require";
import { loadConfig } from "@/lib/config";
import { genericErrorResponse } from "@/lib/http/route";
import { runAuditedOperation } from "@/lib/operations/with-audit";
import { assertTrustedMutationOrigin } from "@/lib/security/origin";
import { assertSafeObjectKey, objectKeyUnderPrefix } from "@/lib/objects/keys";
import { getS3Service } from "@/lib/s3/client";
import { transferRepository } from "@/db/transfers";

function resolveUploadKey(form: FormData, file: File): string {
  const listingPrefix = form.get("listingPrefix");
  if (typeof listingPrefix === "string") {
    const objectName = form.get("objectName");
    const relative = typeof objectName === "string" && objectName.trim() ? objectName.trim() : file.name;

    return objectKeyUnderPrefix(listingPrefix, relative);
  }

  const key = form.get("key");
  if (typeof key !== "string") throw new Error("File and key are required");

  return assertSafeObjectKey(key);
}

function resolveCreatePrefix(form: FormData): string {
  const parentPrefix = form.get("parentPrefix");
  const folderName = form.get("folderName");
  if (typeof parentPrefix === "string" && typeof folderName === "string") {
    return objectKeyUnderPrefix(parentPrefix, folderName);
  }

  const prefix = form.get("prefix");
  if (typeof prefix !== "string") throw new Error("Prefix is required");

  return prefix;
}

export const runtime = "nodejs";

type Context = { params: Promise<{ bucket: string }> };

function auditContext(
  request: Request,
  actor: Awaited<ReturnType<typeof getCurrentActor>>,
  action: string,
  bucket: string,
  objectKey?: string,
  prefix?: string
) {
  return {
    actorSub: actor.sub,
    username: actor.username,
    email: actor.email,
    action,
    bucket,
    objectKey,
    prefix,
    correlationId: crypto.randomUUID(),
    sourceIp: request.headers.get("x-forwarded-for"),
    userAgent: request.headers.get("user-agent")
  };
}

export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    const { bucket } = await params;
    const actor = await requireCapability("list");
    const url = new URL(request.url);
    const search = url.searchParams.get("search");

    if (search?.trim()) {
      const listingPrefix = url.searchParams.get("prefix") ?? "";
      const searchContinuationToken = url.searchParams.get("searchContinuationToken") ?? undefined;
      const results = await runAuditedOperation(
        { audit: auditRepository, context: auditContext(request, actor, "search-objects", bucket, undefined, search) },
        () => getS3Service().searchObjects(bucket, search, listingPrefix, searchContinuationToken)
      );

      return Response.json(results, { headers: { "Cache-Control": "no-store" } });
    }

    const prefix = url.searchParams.get("prefix") ?? "";
    const continuationToken = url.searchParams.get("continuationToken") ?? undefined;
    const listing = await runAuditedOperation(
      { audit: auditRepository, context: auditContext(request, actor, "list-objects", bucket, prefix) },
      () => getS3Service().listObjects(bucket, prefix, continuationToken)
    );

    return Response.json(listing, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return genericErrorResponse(error);
  }
}

export async function POST(request: Request, { params }: Context): Promise<Response> {
  try {
    const { bucket } = await params;
    const config = loadConfig();
    assertTrustedMutationOrigin(request, config.applicationOrigin);
    const form = await request.formData();
    const action = form.get("action");

    if (action === "create-prefix") {
      const actor = await requireCapability("createPrefix");
      let markerPrefix: string;
      try {
        markerPrefix = resolveCreatePrefix(form);
      } catch {
        return Response.json({ error: "Prefix is required" }, { status: 400, headers: { "Cache-Control": "no-store" } });
      }
      await runAuditedOperation(
        { audit: auditRepository, context: auditContext(request, actor, "create-prefix", bucket, markerPrefix) },
        () => getS3Service().createPrefixMarker(bucket, markerPrefix)
      );
      return Response.json({ status: "created" }, { status: 201, headers: { "Cache-Control": "no-store" } });
    }

    const actor = await requireCapability("upload");
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ error: "File is required" }, { status: 400, headers: { "Cache-Control": "no-store" } });

    let key: string;
    try {
      key = resolveUploadKey(form, file);
    } catch (error) {
      return genericErrorResponse(error);
    }
    const lease = await transferRepository.acquire({ actorSub: actor.sub, type: "upload", limit: config.transferLimit });
    if (!lease.granted) return Response.json({ error: "Upload transfer limit reached" }, { status: 429, headers: { "Cache-Control": "no-store" } });

    try {
      await runAuditedOperation(
        { audit: auditRepository, context: auditContext(request, actor, "upload", bucket, key) },
        () => getS3Service().putObject(bucket, key, Readable.fromWeb(file.stream() as never), file.type, file.size, form.get("overwrite") === "true")
      );
    } finally {
      await transferRepository.release(lease.id);
    }

    return Response.json({ status: "uploaded" }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return genericErrorResponse(error);
  }
}
