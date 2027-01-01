import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";

import { connectionAtomRuntime } from "~/connection/runtime";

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
