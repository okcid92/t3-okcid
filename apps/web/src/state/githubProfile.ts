import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";

import type { ContributionDay } from "~/components/chat/threadDetailsProgress.logic";
import { connectionAtomRuntime } from "~/connection/runtime";

declare global {
  interface Window {
    githubContributions?: { read: (login: string) => Promise<readonly ContributionDay[] | null> };
  }
}

const GitHubProfile = Schema.Struct({
  name: Schema.NullOr(Schema.String),
  avatar_url: Schema.String,
  public_repos: Schema.Number,
  followers: Schema.Number,
});

/** Public profile of a login. Kept for the app's lifetime: GitHub allows 60 anonymous reads an hour. */
export const githubProfileAtom = Atom.family((login: string) =>
  connectionAtomRuntime
    .atom(
      HttpClient.get(`https://api.github.com/users/${encodeURIComponent(login)}`).pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap(HttpClientResponse.schemaBodyJson(GitHubProfile)),
        // Trace headers and login-bearing spans have no business at GitHub or in telemetry.
        Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
      ),
    )
    .pipe(Atom.keepAlive, Atom.withLabel("web:github-profile")),
);

class GitHubContributionsError extends Schema.TaggedError<GitHubContributionsError>()(
  "GitHubContributionsError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not read the GitHub contribution graph.";
  }
}

const CONTRIBUTIONS_REFRESH = "30 minutes";

/** Null outside the desktop app: github.com does not let a page read the graph. */
export const githubContributionsAtom = Atom.family((login: string) =>
  Atom.make(
    Effect.tryPromise({
      try: () => window.githubContributions?.read(login) ?? Promise.resolve(null),
      catch: (cause) => new GitHubContributionsError({ cause }),
    }),
  ).pipe(
    Atom.withRefresh(CONTRIBUTIONS_REFRESH),
    Atom.keepAlive,
    Atom.withLabel("web:github-contributions"),
  ),
);
