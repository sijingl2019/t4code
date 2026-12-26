import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";

import { DraftId, useComposerDraftStore } from "../composerDraftStore";
import { projectTerminalRef, readDrawerTerminalRef, terminalRefProject } from "./projectTerminal";

const environmentId = EnvironmentId.make("env");
const project = scopeProjectRef(environmentId, ProjectId.make("project:one"));

it("gives every chat of a project the same drawer", () => {
  const first = ThreadId.make("first");
  const second = ThreadId.make("second");
  const other = ThreadId.make("other");
  const { setLogicalProjectDraftThreadId } = useComposerDraftStore.getState();
  const addDraft = (threadId: ThreadId, ref: typeof project) =>
    setLogicalProjectDraftThreadId(`logical-${threadId}`, ref, DraftId.make(`draft-${threadId}`), {
      threadId,
    });
  addDraft(first, project);
  addDraft(second, project);
  addDraft(other, scopeProjectRef(environmentId, ProjectId.make("project:two")));

  const drawerOf = (threadId: ThreadId) =>
    readDrawerTerminalRef(scopeThreadRef(environmentId, threadId));
  expect(drawerOf(first)).toEqual(projectTerminalRef(project));
  expect(drawerOf(second)).toEqual(drawerOf(first));
  expect(drawerOf(other)).not.toEqual(drawerOf(first));
  expect(terminalRefProject(drawerOf(first))).toEqual(project);
});

it("leaves an unknown thread on its own ref", () => {
  const ref = scopeThreadRef(environmentId, ThreadId.make("not-loaded"));
  expect(readDrawerTerminalRef(ref)).toBe(ref);
  expect(terminalRefProject(ref)).toBeNull();
});
