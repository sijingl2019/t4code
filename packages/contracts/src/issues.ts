import * as Schema from "effect/Schema";

import { ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** Marker at the start of an issue's plain-text description that opts it into auto development. */
const ISSUE_AUTO_DEV_MARKERS = ["#!t4code", "@t4code"];

function markerOf(text: string): string | undefined {
  return ISSUE_AUTO_DEV_MARKERS.find((marker) => text.startsWith(marker));
}

export const IssueAttachmentRef = Schema.Struct({
  name: Schema.String,
  url: Schema.String,
  isImage: Schema.Boolean,
});
export type IssueAttachmentRef = typeof IssueAttachmentRef.Type;

export const OnesIssueComment = Schema.Struct({
  author: Schema.String,
  createdAt: Schema.String,
  text: Schema.String,
});
export type OnesIssueComment = typeof OnesIssueComment.Type;

export const Issue = Schema.Struct({
  uuid: Schema.String,
  /** Display key, e.g. `ONES-123`. */
  key: Schema.String,
  number: Schema.Number,
  title: Schema.String,
  /** Plain text; the auto-dev marker is read from here. */
  descriptionText: Schema.String,
  status: Schema.String,
  /** Tracker status id; set on listed issues. */
  statusId: Schema.optionalKey(Schema.String),
  url: Schema.String,
  /** Id of the tracker project the issue belongs to. */
  trackerProjectId: Schema.String,
  /** Id of the configured tracker connection (`issueTrackers[].id`) the issue came from. */
  trackerId: Schema.String,
  updatedAt: Schema.String,
  comments: Schema.Array(OnesIssueComment),
  attachments: Schema.Array(IssueAttachmentRef),
});
export type Issue = typeof Issue.Type;

export const OnesIssueListInput = Schema.Struct({ projectId: ProjectId });
export type OnesIssueListInput = typeof OnesIssueListInput.Type;

export const IssueGetInput = Schema.Struct({
  issueUuid: TrimmedNonEmptyString,
  trackerId: Schema.optionalKey(TrimmedNonEmptyString),
});
export type IssueGetInput = typeof IssueGetInput.Type;

/** Picks one configured tracker; omitted means the first one. */
export const IssueTrackerInput = Schema.Struct({
  trackerId: Schema.optionalKey(TrimmedNonEmptyString),
});
export type IssueTrackerInput = typeof IssueTrackerInput.Type;

/** An attachment downloaded by the server, sent inline so the composer can attach it. */
export const IssueFile = Schema.Struct({
  name: Schema.String,
  mimeType: Schema.String,
  dataBase64: Schema.String,
});
export type IssueFile = typeof IssueFile.Type;

export const IssueGetResult = Schema.Struct({
  issue: Issue,
  /** Ready-to-send prompt text built from the issue (title, description, comments, links). */
  prompt: Schema.String,
  files: Schema.Array(IssueFile),
});
export type IssueGetResult = typeof IssueGetResult.Type;

export const IssueTestConnectionResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
});
export type IssueTestConnectionResult = typeof IssueTestConnectionResult.Type;

/** A project in the issue tracker (e.g. an ONES project), not a T4 project. */
export const IssueTrackerProject = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});
export type IssueTrackerProject = typeof IssueTrackerProject.Type;

export const IssueTrackerStatus = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  /** Tracker's own grouping, e.g. ONES `to_do` / `in_progress` / `done`. */
  category: Schema.String,
});
export type IssueTrackerStatus = typeof IssueTrackerStatus.Type;

/** What the settings UI needs to bind projects and pick statuses. */
export const IssueTrackerCatalog = Schema.Struct({
  projects: Schema.Array(IssueTrackerProject),
  statuses: Schema.Array(IssueTrackerStatus),
});
export type IssueTrackerCatalog = typeof IssueTrackerCatalog.Type;

export class IssueTrackerError extends Schema.TaggedError<IssueTrackerError>()(
  "IssueTrackerError",
  { message: Schema.String },
) {}

/** True when the description opts into auto development (`#!t4code` or `@t4code` at its start). */
export function hasAutoDevMarker(descriptionText: string): boolean {
  return markerOf(descriptionText.trimStart()) !== undefined;
}

/**
 * The T4 project title on the marker line, e.g. `#!t4code qiko-manager`. A marker followed by
 * multiple words stays untargeted so inline descriptions keep their existing meaning.
 */
export function autoDevProjectName(descriptionText: string): string | null {
  const text = descriptionText.trimStart();
  const marker = markerOf(text);
  if (!marker) return null;
  const tail = text.slice(marker.length);
  if (tail === "" || !/^\s/.test(tail)) return null;
  // ONES puts `[image]` in descriptionText for an inline image, glued to the text before it.
  const firstLine = tail
    .split(/\r?\n/, 1)[0]!
    .replace(/\[image\]/gi, " ")
    .trim();
  return firstLine !== "" && !/\s/.test(firstLine) ? firstLine : null;
}

/** True when the issue is untargeted or names this T4 project. */
export function autoDevProjectMatches(descriptionText: string, projectName: string): boolean {
  const target = autoDevProjectName(descriptionText);
  return target === null || target.toLowerCase() === projectName.trim().toLowerCase();
}

/** Description without the auto-dev marker and optional target project. */
export function stripAutoDevDirective(descriptionText: string): string {
  const text = descriptionText.trimStart();
  const marker = markerOf(text);
  if (!marker) return descriptionText.trim();
  const rest = text.slice(marker.length);
  if (autoDevProjectName(text) === null) return rest.trim();
  const newline = rest.search(/\r?\n/);
  return newline === -1 ? "" : rest.slice(newline).trim();
}

/** A T4 project a tracker project is bound to. */
export const IssueBoardProject = Schema.Struct({ id: ProjectId, name: Schema.String });
export type IssueBoardProject = typeof IssueBoardProject.Type;

/** One issue assigned to the user. */
export const IssueBoardRow = Schema.Struct({
  issue: Issue,
  trackerProjectName: Schema.String,
  /** T4 projects bound to the issue's tracker project; empty when it is not linked yet. */
  projects: Schema.Array(IssueBoardProject),
  /** The thread started for this issue from the board or by auto development. */
  threadId: Schema.NullOr(ThreadId),
});
export type IssueBoardRow = typeof IssueBoardRow.Type;

export const IssueBoard = Schema.Struct({
  rows: Schema.Array(IssueBoardRow),
  /** Names of every project in the readable trackers, for the project filter. */
  trackerProjectNames: Schema.Array(Schema.String),
  /** Statuses per tracker id, for the status pickers. */
  statuses: Schema.Record(Schema.String, Schema.Array(IssueTrackerStatus)),
  /** Trackers that could not be read, with the reason. */
  errors: Schema.Array(Schema.String),
});
export type IssueBoard = typeof IssueBoard.Type;

/** An assigned, marked issue and the bound T4 project it runs in; `threadId` once started. */
export const IssueAutoDevCandidate = Schema.Struct({
  trackerId: Schema.String,
  issueUuid: Schema.String,
  key: Schema.String,
  title: Schema.String,
  status: Schema.String,
  url: Schema.String,
  projectId: ProjectId,
  projectName: Schema.String,
  threadId: Schema.NullOr(ThreadId),
});
export type IssueAutoDevCandidate = typeof IssueAutoDevCandidate.Type;

export const IssueAutoDevDispatch = Schema.Struct({
  started: Schema.Array(IssueAutoDevCandidate),
  failed: Schema.Array(
    Schema.Struct({ key: Schema.String, projectName: Schema.String, error: Schema.String }),
  ),
  /** Trackers or projects that could not be read. */
  errors: Schema.Array(Schema.String),
});
export type IssueAutoDevDispatch = typeof IssueAutoDevDispatch.Type;

export const IssueExecuteInput = Schema.Struct({
  trackerId: TrimmedNonEmptyString,
  issueUuid: TrimmedNonEmptyString,
  projectId: ProjectId,
});
export type IssueExecuteInput = typeof IssueExecuteInput.Type;

export const IssueSetStatusInput = Schema.Struct({
  trackerId: TrimmedNonEmptyString,
  issueUuid: TrimmedNonEmptyString,
  statusId: TrimmedNonEmptyString,
});
export type IssueSetStatusInput = typeof IssueSetStatusInput.Type;
