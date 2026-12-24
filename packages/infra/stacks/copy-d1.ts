// Copies a D1 database, data included, into a new one in Asia. D1 cannot move a
// database, so this is how one changes region. It never touches the source:
//
//   COPY_D1_FROM=<database id> COPY_D1_TO=<new name> \
//     alchemy deploy --config stacks/copy-d1.ts --stage <new name>
//
// Alchemy's own `clone` cannot do it here: D1 exports a table's rows before the
// tables they point at, and the import stops with "no such table". So this
// exports the schema and the rows apart, and imports the schema first.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as Cloudflare from "@alchemy.run/cloudflare";
import { exportDatabase } from "@alchemy.run/cloudflare/D1/ExportDatabase";
import * as Alchemy from "alchemy";
import { localState } from "alchemy/State";
import * as Effect from "effect/Effect";

const { COPY_D1_FROM: from, COPY_D1_TO: to } = process.env;
if (!from || !to) throw new Error("Set COPY_D1_FROM (a database id) and COPY_D1_TO (a name)");

// The dump holds personal data, so it goes when the process does.
const folder = mkdtempSync(join(tmpdir(), "copy-d1-"));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));

export default Alchemy.Stack(
  "copy-d1",
  { providers: Cloudflare.providers(), state: localState() },
  Effect.gen(function* () {
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment;
    const dump = (dumpOptions: { noData?: boolean; noSchema?: boolean }) =>
      exportDatabase({ accountId, databaseId: from, dumpOptions }).pipe(
        Effect.flatMap(({ signedUrl }) =>
          Effect.promise(async () => {
            const res = await fetch(signedUrl);
            if (!res.ok) throw new Error(`Could not read the export (${res.status})`);
            return res.text();
          }),
        ),
        Effect.orDie,
      );
    const schema = yield* dump({ noData: true });
    const rows = yield* dump({ noSchema: true });
    const file = join(folder, "dump.sql");
    writeFileSync(file, `${schema}\n${rows}`);

    const copy = yield* Cloudflare.D1.Database("copy", {
      name: to,
      primaryLocationHint: "apac",
      importFiles: [file],
    }).pipe(Alchemy.RemovalPolicy.retain());
    return { databaseId: copy.databaseId, name: copy.databaseName };
  }),
);
