# DGT ERP private Titan mailbox archive

## Mail workflow

DGT ERP is the user-facing mailbox. Titan is the IMAP/SMTP transport.
Use the ERP Email workspace for sending and receiving messages and opening
attachments. The existing document-email dialog attaches generated PDF
documents directly to ERP email. No manual PDF download or external mail UI
is required for that workflow.

When a country, country branch, or city branch is saved with an explicit
email address, the ERP attempts to register the address under its exact
organization scope. DGT addresses use the canonical DGT provider; external
domains must have an explicitly configured active provider. Existing
mailboxes, settings and credentials are not reassigned or overwritten.
The API returns a separate mailboxLink result. Registration does not
create a real hosted mailbox or authorize a mail password. The mailbox
must already exist at the provider; an authorized Super Admin connects
it once in ERP Mail Management using the existing encrypted credential form.

## Server-side export / backup

The Super Admin can select Export from a connected DGT mailbox's actions in
Mail Management. The resulting archive is retained on the server; the browser
only receives progress, never the backup payload or credentials. The operation
reads every selectable IMAP folder with a read-only mailbox session and records
the UID validity, initial message UIDs, full RFC822 EML (including MIME
attachments), flags, internal date and SHA-256. New arrivals during the run
are not silently treated as part of the captured snapshot.

The owner must configure DGT_MAIL_BACKUP_DIR in the ERP process environment
before enabling this operation. It must be an existing absolute persistent
directory, outside the application tree and web roots, owned by the actual
ERP process user, accessible only to that user (0700; EML and manifests 0600),
and not a symlink or a path resolved via a symlink. Use an encrypted,
access-controlled volume with sufficient capacity. Do not expose it through
FTP, HTTP or the public application. Apply an owner-approved retention policy
and a separate encrypted/offsite backup; the feature does not delete old
archives, automatically schedule exports, or restore messages to the mail host.

Each export preserves a separate snapshot. An interrupted pending operation can
resume with Export; an incomplete/failed snapshot remains on disk and is not
represented as successful. A new export can be made afterward. A crash may
leave a global lock; only the owner may remove a verified stale lock after
confirming no archive operation is running. Never delete a lock to bypass a
running job.

Limits: 50,000 messages, 50 MiB individual source, 20 GiB per snapshot, 256 MiB
disk reserve, up to 25 messages per HTTP page (with a soft time budget).
Large/unsupported mailboxes fail safely rather than report a partial snapshot
as complete. The archive is private server storage, not a second editable
inbox. The live ERP Email workspace remains the place to view mail.

## Deployment / verification

No schema migration, financial update, production-data test, permissions
bypass, provider credential or DNS change is included. Test against synthetic
fixtures and the repository CI; release only under the existing owner-controlled
gate. Runtime confirmation requires authorized mailbox connections and the
private storage configuration above. Verify the inbox and a non-destructive
archive with message counts and manifest hash checks; a green CI is not
proof that live mail credentials or historical records are present.
