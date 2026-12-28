/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import {
  fileAttachmentTooLargeMessage,
  uploadTooLargeMessage,
} from "@t3tools/client-runtime/state/attachments";
import {
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
} from "@t3tools/contracts/chatAttachment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerConfig } from "@t3tools/contracts/server";

import {
  classifyComposerAttachmentFile,
  composerFileAttachmentMimeType,
  environmentFileUploadLimit,
  normalizeComposerImageFileMimeType,
} from "../components/chat/composerAttachmentFiles";
import type { ComposerFileAttachment, ComposerImageAttachment } from "../composerDraftStore";
import { readResizeImageAttachments } from "../hooks/useResizeImageAttachments";
import type { MessageResolver } from "../i18n/messages";
import { releaseDraftAttachments } from "../lib/attachmentUploadQueue";
import { MAX_COMPRESSIBLE_SOURCE_BYTES, prepareImageForAttachment } from "../lib/imageCompression";
import { randomUUID } from "../lib/utils";
import { readPreparedConnection } from "../state/session";

export type QuickChatFile = ComposerImageAttachment | ComposerFileAttachment;

export const QUICK_CHAT_FILES_FULL = `You can attach up to ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files per message.`;

async function prepareImage(source: File): Promise<QuickChatFile> {
  const tooLarge = `'${source.name}' is too large to attach, even after compression.`;
  if (source.size > MAX_COMPRESSIBLE_SOURCE_BYTES) throw new Error(tooLarge);
  const result = await prepareImageForAttachment(
    normalizeComposerImageFileMimeType(source),
    PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
    { resize: readResizeImageAttachments() },
  );
  if (!result.ok) {
    throw new Error(
      result.reason === "unreadable" ? `'${source.name}' could not be read as an image.` : tooLarge,
    );
  }
  const { file } = result;
  return {
    type: "image",
    id: randomUUID(),
    name: file.name.trim() || "image",
    mimeType: file.type,
    sizeBytes: file.size,
    previewUrl: URL.createObjectURL(file),
    file,
  };
}

/** Checks one picked file as the composer does. Rejects with the reason it cannot be attached. */
export async function prepareQuickChatFile(
  source: File,
  m: MessageResolver,
): Promise<QuickChatFile> {
  if (source.size === 0) throw new Error(`'${source.name}' is empty or could not be read.`);
  const kind = classifyComposerAttachmentFile(source);
  if (kind === "image") return prepareImage(source);
  if (kind === "unsupported-image") {
    throw new Error(
      `'${source.name}' is not a supported image type. Attach GIF, HEIC, HEIF, JPEG, PNG, or WebP images.`,
    );
  }
  if (source.size > PROVIDER_SEND_TURN_MAX_FILE_BYTES) {
    throw new Error(
      fileAttachmentTooLargeMessage(source.name, PROVIDER_SEND_TURN_MAX_FILE_BYTES, m),
    );
  }
  const mimeType = composerFileAttachmentMimeType(source);
  const file =
    source.type === mimeType
      ? source
      : new File([source], source.name, { type: mimeType, lastModified: source.lastModified });
  return {
    type: "file",
    id: randomUUID(),
    name: file.name.trim() || "file",
    mimeType,
    sizeBytes: file.size,
    file,
  };
}

/** Why the chosen environment cannot take these files; its limit is only known once it is picked. */
export function quickChatFilesProblem(
  files: ReadonlyArray<QuickChatFile>,
  environmentId: EnvironmentId,
  config: ServerConfig | null,
  m: MessageResolver,
): string | null {
  const others = files.filter((file) => file.type === "file");
  if (others.length === 0) return null;
  const { maxFileAttachmentBytes, indirectRoute } = environmentFileUploadLimit(
    config,
    readPreparedConnection(environmentId),
  );
  if (maxFileAttachmentBytes === null) return "This server does not support file attachments.";
  const oversized = others.find((file) => file.sizeBytes > maxFileAttachmentBytes);
  return oversized === undefined
    ? null
    : uploadTooLargeMessage(oversized, maxFileAttachmentBytes, indirectRoute, m);
}

/** Frees previews and uploads the server has not bound to a message. */
export function releaseQuickChatFiles(files: ReadonlyArray<QuickChatFile>): void {
  releaseDraftAttachments([...files]);
  for (const file of files) if (file.type === "image") URL.revokeObjectURL(file.previewUrl);
}
