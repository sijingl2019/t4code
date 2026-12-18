/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { planProjectRemoval } from "@t3tools/client-runtime/state/projects";
import { mapAtomCommandResult, settlePromise } from "@t3tools/client-runtime/state/runtime";
import type { ProjectIconOverride } from "@t3tools/contracts";
import { useMessages } from "gt-react";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  EllipsisIcon,
  FolderOpenIcon,
  LinkIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  XIcon,
} from "lucide-react";
import { useLocation, useNavigate } from "@tanstack/react-router"; // t4code
import { lazy, Suspense, useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import {
  checkProjectAccess,
  reportProjectFailure,
  useProjectGroupUpdate,
  useProjectPin,
} from "../../hooks/useProjectGroupUpdate";
import { editorLabelForPlatform } from "../../editorLabels";
import { usePreferredEditor } from "../../editorPreferences";
import {
  IssueProjectLinkDialog,
  IssueProjectLinksFields,
  useIssueProjectLinks,
  type IssueLinkSelection,
} from "../../issues/OnesProjectLinks";
import { linkableIssueTrackers } from "../../issues/useIssueTrackerCatalog";
import { usePullProjectIssues } from "../../issues/usePullProjectIssues";
import { serverEnvironment } from "../../state/server";
import { releaseProjectDraftUploads } from "../../lib/composerDraftUploads";
import { getLocalFileManagerName } from "../../lib/utils";
import { readLocalApi } from "../../localApi";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import {
  useServerConfigs,
  useQuietThreadShells,
  waitForProjectRemoval,
} from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { projectEnvironment } from "../../state/projects";
import { shellEnvironment } from "../../state/shell";
import { readUnloadedThreadCount } from "../../state/olderSettledShelf";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { editorIconOptions } from "../editorIcons";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { RefreshIcon } from "../ui/refresh-icon";
import { useHasIssueBinding } from "./OnesIssuePickerDialog";
import { botForProject, type EnvironmentId, type ProjectId } from "@t3tools/contracts"; // t4code

const ProjectIconPickerDialog = lazy(() =>
  import("../settings/ProjectIconPickerDialog").then((module) => ({
    default: module.ProjectIconPickerDialog,
  })),
);

/** The project folder's "…" menu: pin, edit, link and pull issues, reveal, archive, remove. */
export function ProjectFolderMenu(props: {
  group: SidebarProjectSnapshot;
  onOpenSettings: (group: SidebarProjectSnapshot) => void;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const [onesOpen, setOnesOpen] = useState(false);
  // t4code: a bot's folder opens the bot's page.
  const navigate = useNavigate();
  const bot = botForProject(
    useServerConfigs().get(props.group.environmentId)?.settings?.bots,
    props.group.id,
  );
  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={`More actions for ${props.group.displayName}`}
            />
          }
        >
          <EllipsisIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="end">
          {/* Mounted only while open, so idle folder rows carry no extra subscriptions. */}
          <ProjectFolderMenuItems
            group={props.group}
            onEdit={() =>
              bot // t4code
                ? void navigate({ to: "/bots/$botId", params: { botId: bot.id } })
                : setEditOpen(true)
            }
            onLinkOnes={() => setOnesOpen(true)}
            isBot={bot !== undefined} // t4code
          />
        </MenuPopup>
      </Menu>
      {editOpen ? (
        <EditProjectDialog
          group={props.group}
          onClose={() => setEditOpen(false)}
          onOpenSettings={() => {
            setEditOpen(false);
            props.onOpenSettings(props.group);
          }}
        />
      ) : null}
      {onesOpen ? (
        <IssueProjectLinkDialog
          environmentId={props.group.environmentId}
          workspaceRoot={props.group.workspaceRoot}
          projectName={props.group.displayName}
          onClose={() => setOnesOpen(false)}
        />
      ) : null}
    </>
  );
}

function ProjectFolderMenuItems({
  group,
  onEdit,
  onLinkOnes,
  isBot,
}: {
  group: SidebarProjectSnapshot;
  onEdit: () => void;
  onLinkOnes: () => void;
  isBot: boolean;
}) {
  const { canPinProjectGroup, setProjectGroupPinned } = useProjectPin();
  const { updateProjectGroup, canOrganizeProjectGroup } = useProjectGroupUpdate();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const config = useServerConfigs().get(group.environmentId);
  const openInEditor = useAtomCommand(shellEnvironment.openInEditor, "open in editor");
  const removeProject = useRemoveProjectGroup(group);
  const removeBot = useRemoveBot(group); // t4code
  const isLocal = group.environmentId === primaryEnvironmentId;
  const canReveal = isLocal && config?.availableEditors.includes("file-manager") === true;
  // The same editor the thread panel's "Open in" button uses.
  const [editor] = usePreferredEditor(config?.availableEditors ?? []);
  const editorOption =
    isLocal && editor !== "file-manager"
      ? editorIconOptions(navigator.platform).find((option) => option.value === editor)
      : undefined;
  const hasIssueBinding = useHasIssueBinding(group.environmentId, group.workspaceRoot);
  const { canPull, pulling, pull } = usePullProjectIssues(group.environmentId, group.id);

  return (
    <>
      {canPinProjectGroup(group) ? (
        <MenuItem onClick={() => setProjectGroupPinned(group, !group.pinned)}>
          {group.pinned ? <PinOffIcon /> : <PinIcon />}
          {group.pinned ? "Unpin" : "Pin"}
        </MenuItem>
      ) : null}
      <MenuItem onClick={onEdit}>
        <PencilIcon />
        Edit
      </MenuItem>
      {!isBot && linkableIssueTrackers(config?.settings).length > 0 ? (
        <MenuItem onClick={onLinkOnes}>
          <LinkIcon />
          Link Trackers
        </MenuItem>
      ) : null}
      {!isBot && hasIssueBinding && canPull ? (
        <MenuItem disabled={pulling} onClick={() => void pull()}>
          <RefreshIcon refreshing={pulling} />
          Pull Issues Now
        </MenuItem>
      ) : null}
      {canReveal || editorOption ? <MenuSeparator /> : null}
      {canReveal ? (
        <MenuItem
          onClick={() =>
            void openInEditor({
              environmentId: group.environmentId,
              input: { cwd: group.workspaceRoot, editor: "file-manager" },
            })
          }
        >
          <FolderOpenIcon />
          Open in {getLocalFileManagerName(navigator.platform)}
        </MenuItem>
      ) : null}
      {editorOption ? (
        <MenuItem
          onClick={() =>
            void openInEditor({
              environmentId: group.environmentId,
              input: { cwd: group.workspaceRoot, editor: editorOption.value },
            })
          }
        >
          <editorOption.Icon />
          Open in {editorLabelForPlatform(editorOption.value, navigator.platform)}
        </MenuItem>
      ) : null}
      <MenuSeparator />
      {!isBot && canOrganizeProjectGroup(group.memberProjects) ? (
        <MenuItem
          onClick={() =>
            void updateProjectGroup(
              group.memberProjects,
              { archived: !group.archived },
              group.archived ? "Failed to unarchive project" : "Failed to archive project",
            )
          }
        >
          {group.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
          {group.archived ? "Unarchive project" : "Archive project"}
        </MenuItem>
      ) : null}
      {isBot ? (
        // t4code: a bot is deleted as a bot; its home folder stays on disk.
        <MenuItem variant="destructive" onClick={() => void removeBot()}>
          <XIcon />
          Delete bot
        </MenuItem>
      ) : (
        <MenuItem variant="destructive" onClick={() => void removeProject()}>
          <XIcon />
          Remove project
        </MenuItem>
      )}
    </>
  );
}

/** Releases draft uploads and clears draft threads after a project has been deleted on the server. */
async function cleanupRemovedProjectDrafts(
  environmentId: EnvironmentId,
  projectId: ProjectId,
  threads: ReturnType<typeof useQuietThreadShells>,
) {
  const projectRef = scopeProjectRef(environmentId, projectId);
  await waitForProjectRemoval(projectRef);
  releaseProjectDraftUploads(
    projectRef,
    threads
      .filter((thread) => thread.environmentId === environmentId && thread.projectId === projectId)
      .map((thread) => scopeThreadRef(thread.environmentId, thread.id)),
  );
  const draftStore = useComposerDraftStore.getState();
  const draft = draftStore.getDraftThreadByProjectRef(projectRef);
  if (draft) draftStore.clearDraftThread(draft.draftId);
  draftStore.clearProjectDraftThreadId(projectRef);
}

/** t4code: deletes the bot whose home this folder is, with its chats; SOUL.md and MEMORY.md stay. */
function useRemoveBot(group: SidebarProjectSnapshot) {
  const bot = botForProject(useServerConfigs().get(group.environmentId)?.settings?.bots, group.id);
  const threads = useQuietThreadShells();
  const deleteBot = useAtomCommand(serverEnvironment.deleteBot, { reportFailure: true });
  const navigate = useNavigate();
  const pathname = useLocation({ select: (location) => location.pathname });
  return async () => {
    const api = readLocalApi();
    if (!api || !bot) return;
    const confirmed = await settlePromise(() =>
      api.dialogs.confirm(
        `Delete the bot "${bot.name}" and its chats? Its home folder, with SOUL.md and MEMORY.md, stays on disk.`,
        { variant: "destructive" },
      ),
    );
    if (confirmed._tag === "Failure" || !confirmed.value) return;
    const result = await deleteBot({ environmentId: group.environmentId, input: { id: bot.id } });
    if (result._tag !== "Success") return;
    await cleanupRemovedProjectDrafts(group.environmentId, bot.projectId, threads);
    if (pathname === `/bots/${encodeURIComponent(bot.id)}` || pathname === `/bots/${bot.id}`) {
      void navigate({ to: "/" });
    }
  };
}

/** Same removal as Settings → Project → Danger, for the whole group. */
function useRemoveProjectGroup(group: SidebarProjectSnapshot) {
  const m = useMessages();
  const threads = useQuietThreadShells();
  const deleteProject = useOrchestrationCommand(projectEnvironment.delete, {
    reportFailure: false,
  });
  return async () => {
    const members = group.memberProjects;
    if (checkProjectAccess(members, "Failed to remove project", m)) return;
    const api = readLocalApi();
    if (!api) return;
    const { projectThreads, confirmationMessage } = planProjectRemoval({
      members,
      groupMemberCount: members.length,
      hasOtherMembers: false,
      displayName: group.displayName,
      threads,
      unloadedThreadCount: readUnloadedThreadCount(members, threads),
    });
    const confirmed = await settlePromise(() =>
      api.dialogs.confirm(confirmationMessage, { variant: "destructive" }),
    );
    if (confirmed._tag === "Failure" || !confirmed.value) return;
    for (const member of members) {
      if (checkProjectAccess([member], "Failed to remove project", m)) return;
      const result = mapAtomCommandResult(
        await deleteProject({
          environmentId: member.environmentId,
          input: { projectId: member.id, force: true },
        }),
        () => undefined,
      );
      if (result._tag === "Failure") {
        reportProjectFailure(`Failed to remove "${member.title}"`, result, m);
        return;
      }
      await cleanupRemovedProjectDrafts(member.environmentId, member.id, projectThreads);
    }
  };
}

function EditProjectDialog({
  group,
  onClose,
  onOpenSettings,
}: {
  group: SidebarProjectSnapshot;
  onClose: () => void;
  onOpenSettings: () => void;
}) {
  const { updateProjectGroup } = useProjectGroupUpdate();
  const links = useIssueProjectLinks(group.environmentId, group.workspaceRoot);
  const [name, setName] = useState(group.displayName);
  const [icon, setIcon] = useState<ProjectIconOverride | null>(group.projectIcon ?? null);
  const [selection, setSelection] = useState<IssueLinkSelection>({});
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const title = name.trim();
  const iconChanged = icon !== (group.projectIcon ?? null);
  const save = async () => {
    if (!title) return;
    setBusy(true);
    const update = {
      ...(title !== group.displayName ? { title } : {}),
      ...(iconChanged ? { projectIcon: icon, faviconPath: null } : {}),
    };
    const saved =
      Object.keys(update).length === 0 ||
      (await updateProjectGroup(group.memberProjects, update, "Failed to update project"))._tag ===
        "Success";
    const linked = saved && (await links.save(selection));
    setBusy(false);
    if (linked) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPopup className="w-full sm:w-[28rem]">
        <DialogHeader>
          <DialogTitle>Edit project</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Choose a project icon"
                onClick={() => setIconPickerOpen(true)}
              >
                <ProjectFavicon
                  project={iconChanged ? { ...group, projectIcon: icon, faviconPath: null } : group}
                  className="size-4"
                />
              </Button>
              <Input
                autoFocus
                aria-label="Project name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === "Enter") void save();
                }}
              />
            </div>
            <IssueProjectLinksFields
              environmentId={group.environmentId}
              trackers={links.trackers}
              value={(trackerId) => selection[trackerId] ?? links.linkedIds(trackerId)}
              onChange={(trackerId, ids) =>
                setSelection((previous) => ({ ...previous, [trackerId]: ids }))
              }
              disabled={busy}
            />
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="link" className="me-auto" onClick={onOpenSettings}>
            All settings
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || !title}>
            Save
          </Button>
        </DialogFooter>
      </DialogPopup>
      {iconPickerOpen ? (
        <Suspense fallback={null}>
          <ProjectIconPickerDialog
            current={icon}
            projectName={group.title}
            open
            onOpenChange={setIconPickerOpen}
            onSelect={setIcon}
          />
        </Suspense>
      ) : null}
    </Dialog>
  );
}
