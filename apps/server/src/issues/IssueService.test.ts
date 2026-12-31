import { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  autoDevProjectMatches,
  autoDevProjectName,
  hasAutoDevMarker,
  stripAutoDevDirective,
  type Issue,
} from "@t3tools/contracts/issues";
import { describe, expect, it } from "vite-plus/test";

import {
  autoDevCommandId,
  autoDevIssueRef,
  autoDevKey,
  autoDevMessageId,
  buildIssuePrompt,
} from "./IssueService.ts";
import {
  autoDevCommitMessage,
  issueCommitMessage,
  parseIssuePrompt,
} from "@t3tools/shared/issueCommitMessage";
import { extractImages, OnesClient, textToOnesHtml } from "./OnesClient.ts";

const issue: Issue = {
  uuid: "u1",
  key: "ONES-7",
  number: 7,
  title: "Fix login",
  descriptionText: "  #!t4code\nLogin fails on Safari",
  status: "进行中",
  url: "https://ones.example/project/#/team/t/task/u1",
  trackerProjectId: "p1",
  trackerId: "ones",
  updatedAt: "",
  comments: [{ author: "Ann", createdAt: "", text: "repro on 17.2" }],
  attachments: [],
};

describe("ONES issues", () => {
  it("detects the #!t4code marker only at the start of the description", () => {
    expect(hasAutoDevMarker("#!t4code do it")).toBe(true);
    expect(hasAutoDevMarker("\n  #!t4code")).toBe(true);
    expect(hasAutoDevMarker("@t4code do it")).toBe(true);
    expect(autoDevProjectName("@t4code qiko-manager\nx")).toBe("qiko-manager");
    expect(stripAutoDevDirective("@t4code qiko-manager\nLogin fails")).toBe("Login fails");
    expect(hasAutoDevMarker("please #!t4code")).toBe(false);
    expect(hasAutoDevMarker("")).toBe(false);
  });

  it("routes auto-dev to an optional project named after the marker", () => {
    expect(autoDevProjectName("#!t4code qiko-manager\nLogin fails")).toBe("qiko-manager");
    expect(autoDevProjectName(" \r\n  #!t4code\tqiko-manager\r\nLogin fails")).toBe("qiko-manager");
    expect(autoDevProjectName("@t4code hos-platform[image]\n\n")).toBe("hos-platform");
    expect(autoDevProjectName("#!t4code\nLogin fails")).toBeNull();
    expect(autoDevProjectName("#!t4code do it")).toBeNull();
    expect(autoDevProjectName("#!t4codeqiko-manager")).toBeNull();
    expect(autoDevProjectName("please #!t4code qiko-manager")).toBeNull();
    expect(stripAutoDevDirective("#!t4code qiko-manager\nLogin fails")).toBe("Login fails");
    expect(stripAutoDevDirective("#!t4code do it")).toBe("do it");
    expect(autoDevProjectMatches("#!t4code qiko-manager\nLogin fails", "Qiko-Manager")).toBe(true);
    expect(autoDevProjectMatches("#!t4code qiko-manager\nLogin fails", "qiko-chat")).toBe(false);
    expect(autoDevProjectMatches("#!t4code\nLogin fails", "qiko-chat")).toBe(true);
  });

  it("recognises auto-dev threads by their first message id", () => {
    expect(autoDevIssueRef("ones-auto-message:6wpqXE1b")).toEqual({
      trackerId: "ones",
      issueUuid: "6wpqXE1b",
    });
    expect(autoDevIssueRef(`ones-auto-message:${autoDevKey("t2", "6wpqXE1b")}`)).toEqual({
      trackerId: "t2",
      issueUuid: "6wpqXE1b",
    });
    expect(autoDevKey("ones", "6wpqXE1b")).toBe("6wpqXE1b");
    expect(autoDevIssueRef("ones-auto-message:")).toBeNull();
    expect(autoDevIssueRef("ones-auto-message:t2/")).toBeNull();
    expect(autoDevIssueRef("msg-123")).toBeNull();
    expect(autoDevIssueRef(undefined)).toBeNull();
  });

  it("scopes auto-dev message ids to the project and launch attempt", () => {
    const chat = ProjectId.make("qiko-chat");
    const manager = ProjectId.make("qiko-manager");
    const first = autoDevMessageId(chat, "u1", 1);
    const retry = autoDevMessageId(manager, "u1", 2);
    const sameProjectRetry = autoDevMessageId(chat, "u1", 2);

    expect(first).not.toBe(retry);
    expect(first).not.toBe(sameProjectRetry);
    expect(autoDevCommandId(chat, "u1", 1)).not.toBe(autoDevCommandId(manager, "u1", 2));
    expect(autoDevCommandId(chat, "u1", 1)).not.toBe(autoDevCommandId(chat, "u1", 2));
    expect(autoDevIssueRef(first)).toEqual({
      trackerId: "ones",
      issueUuid: "u1",
      projectId: chat,
      launch: 1,
    });
    expect(autoDevIssueRef(retry)).toEqual({
      trackerId: "ones",
      issueUuid: "u1",
      projectId: manager,
      launch: 2,
    });
  });

  it("posts summaries as literal text in ONES comment HTML", () => {
    expect(textToOnesHtml("**done** <b>\r\n\n- a & b")).toBe(
      "<p>**done** &lt;b&gt;</p><p><br></p><p>- a &amp; b</p>",
    );
  });

  it("builds an auto prompt without the marker and with the no-commit rule", () => {
    const prompt = buildIssuePrompt(issue, { auto: true, attachmentPaths: ["C:/a/1-shot.png"] });
    expect(prompt).toContain("[ONES-7] Fix login");
    expect(prompt).toContain("Login fails on Safari");
    expect(prompt).not.toContain("#!t4code");
    expect(prompt).toContain("git commit");
    expect(prompt).toContain("C:/a/1-shot.png");
    expect(prompt).toContain("Ann: repro on 17.2");
    expect(prompt).not.toContain("系统自动完成");
    expect(buildIssuePrompt(issue, { auto: true, autoCommit: true })).toContain("「#7 Fix login」");
  });

  it("builds a targeted auto prompt without the project directive", () => {
    const targeted = { ...issue, descriptionText: "#!t4code qiko-manager\nLogin fails" };
    const prompt = buildIssuePrompt(targeted, { auto: true });
    expect(prompt).toContain("Login fails");
    expect(prompt).not.toContain("#!t4code");
    expect(prompt).not.toContain("qiko-manager");
  });

  it("builds a manual prompt without the auto constraints", () => {
    expect(buildIssuePrompt(issue, { auto: false })).not.toContain("## 约束");
  });

  it("extracts inline images with presigned src and data-uuid name", () => {
    expect(
      extractImages('<p>x</p><img data-uuid="img1" src="https://s3/a.png?sig=1&amp;x=2">'),
    ).toEqual([{ name: "img1", url: "https://s3/a.png?sig=1&x=2", isImage: true }]);
  });

  it("re-logs in once on 401 and maps ONES projects", async () => {
    let logins = 0;
    let graphqlCalls = 0;
    const fakeFetch = (async (url: string) => {
      if (url.endsWith("/auth/login")) {
        logins++;
        return Response.json({ user: { token: `t${logins}`, uuid: "me" }, teams: [{ uuid: "T" }] });
      }
      graphqlCalls++;
      // The team comes from login, so it must already be in the first request's URL.
      if (!url.includes("/team/T/")) return new Response("", { status: 404 });
      if (graphqlCalls === 1) return new Response("", { status: 401 });
      return Response.json({ data: { projects: [{ uuid: "p1", name: "Qiko" }] } });
    }) as typeof fetch;
    const client = new OnesClient(
      { baseUrl: "https://ones.example/", teamUuid: "", email: "a@b", password: "x" },
      fakeFetch,
    );
    expect(await client.listProjects()).toEqual([{ id: "p1", name: "Qiko" }]);
    expect(logins).toBe(2);
  });

  it("blames the password only when ONES itself rejects the login", async () => {
    const failure = (response: Response) =>
      new OnesClient(
        { baseUrl: "https://ones.example", teamUuid: "", email: "a@b", password: "x" },
        (async () => response) as typeof fetch,
      )
        .testConnection()
        .catch((e: Error) => e.message);
    expect(
      await failure(
        Response.json({ code: 401, errcode: "AuthFailure.InvalidPassword" }, { status: 401 }),
      ),
    ).toBe("ONES login rejected (check email/password).");
    const gateway = new Response("<h1>401 Authorization Required</h1>", { status: 401 });
    // Where the request ended up after redirects.
    Object.defineProperty(gateway, "url", { value: "https://gate.example/project/api/login" });
    expect(await failure(gateway)).toBe(
      "https://gate.example refused the request before it reached ONES: check the URL.",
    );
  });

  it("filters listed issues by status: default hides done, include/exclude use status ids", async () => {
    const queries: string[] = [];
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/login")) {
        return Response.json({ user: { token: "t", uuid: "me" }, teams: [{ uuid: "T" }] });
      }
      queries.push(String(init?.body));
      const task = (uuid: string, status: string, name: string) => ({
        uuid,
        number: 1,
        name: uuid,
        status: { uuid: status, name },
        project: { uuid: "p" },
      });
      return Response.json({
        data: {
          tasks: [
            task("a", "todo", "To Do"),
            task("b", "dev", "研发完成"),
            task("c", "test", "待验证"),
          ],
        },
      });
    }) as typeof fetch;
    const client = new OnesClient(
      { baseUrl: "https://ones.example", teamUuid: "", email: "a@b", password: "x" },
      fakeFetch,
    );
    const uuids = async (filter: Parameters<OnesClient["listMyIssues"]>[0]) =>
      (await client.listMyIssues(filter)).map((issue) => issue.uuid);
    expect(await uuids({ mode: "default", statusIds: [] })).toEqual(["a", "c"]);
    // The board's status picker needs the id, not just the name.
    expect(
      (await client.listMyIssues({ mode: "include", statusIds: ["todo"] })).map((i) => i.statusId),
    ).toEqual(["todo"]);
    expect(await uuids({ mode: "include", statusIds: ["dev"] })).toEqual(["b"]);
    expect(await uuids({ mode: "exclude", statusIds: ["todo"] })).toEqual(["b", "c"]);
    // Only the default asks ONES to drop the done category.
    expect(queries.map((q) => q.includes("statusCategory_notIn"))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it("reads uploaded files from task messages and downloads them via the presigned URL", async () => {
    const fakeFetch = (async (url: string) => {
      if (url.endsWith("/auth/login")) {
        return Response.json({ user: { token: "t", uuid: "me" }, teams: [{ uuid: "T" }] });
      }
      if (url.endsWith("/task/u1/info")) {
        return Response.json({ uuid: "u1", number: 7, summary: "S", desc: "", desc_rich: "" });
      }
      if (url.endsWith("/task/u1/messages")) {
        return Response.json({
          messages: [
            {
              type: "discussion",
              send_time: 1,
              text: "",
              resource: { uuid: "r1", name: "report.md", mime: "text/markdown" },
            },
          ],
          count: 1,
          has_next: false,
        });
      }
      if (url.endsWith("/res/attachment/r1")) {
        return Response.json({ uuid: "r1", url: "https://s3.example/report?sig=1" });
      }
      if (url === "https://s3.example/report?sig=1") {
        return new Response("# report", { headers: { "content-type": "text/markdown" } });
      }
      return new Response("", { status: 404 });
    }) as typeof fetch;
    const client = new OnesClient(
      { baseUrl: "https://ones.example", teamUuid: "", email: "a@b", password: "x" },
      fakeFetch,
    );
    const issue = await client.loadIssue("u1");
    expect(issue.attachments.map((a) => a.name)).toEqual(["report.md"]);
    const file = await client.download(issue.attachments[0]!.url);
    expect(new TextDecoder().decode(file.bytes)).toBe("# report");
    expect(file.mimeType).toBe("text/markdown");
  });

  it("builds commit messages from the issue a thread was started from", () => {
    const parsed = parseIssuePrompt(buildIssuePrompt(issue, { auto: true }));
    expect(parsed).toEqual({
      key: "ONES-7",
      title: "Fix login",
      description: "Login fails on Safari",
    });
    expect(issueCommitMessage(parsed!, undefined)).toBe("#7 Fix login\n\nLogin fails on Safari");
    expect(issueCommitMessage(parsed!, "fix cookie expiry")).toBe("#7 fix cookie expiry");
    expect(issueCommitMessage(parsed!, "#7: done")).toBe("#7: done");
    expect(parseIssuePrompt("just a normal request")).toBeNull();
    const auto = autoDevCommitMessage(parsed!, "  Changed a.ts\nTests pass  ");
    expect(auto).toBe("#7 Fix login\n\nChanged a.ts\nTests pass");
    // The Commit-button rule must not rewrite it again.
    expect(issueCommitMessage(parsed!, auto)).toBe(auto);
  });
});
