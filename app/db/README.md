# Database migrations

`migrations/*.sql` is the source of truth for the SQLite schema. Files run in
numeric order and are applied one at a time; SQLite records the applied version
in `PRAGMA user_version`.

## Add a migration

1. Create the next file, for example `0003_add_scan_notes.sql`. Versions must
   run from 1 without gaps, and each file may contain multiple statements.
2. Run `bun run db:generate` to regenerate `src/db/migrations.generated.ts`.
3. Commit the SQL file and the generated module together.

The app cannot read `.sql` files from the device at runtime: the bundler only
packages images and fonts as native assets. `db/generate.ts` therefore inlines
the statements into a TypeScript module that is bundled with the app. The
`nitro-sqlite` `loadFile()` API also requires a native file path and only
supports one statement per line, so it is not used for multi-line migrations.

Never edit an applied migration. The app refuses a database newer than the
last migration, and older app versions report a newer database as unsupported.
