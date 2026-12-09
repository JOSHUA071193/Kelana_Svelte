/**
 * Timestamps the database writes itself (`DEFAULT (GETDATE())`, `SET … = GETDATE()`) are Jakarta
 * wall-clock time — WIB, UTC+7, no daylight saving — stored in `datetime` columns, which carry no
 * time zone. The mssql driver reads such a value as if it were UTC, so a message sent at 10:57 WIB
 * arrives as 10:57Z and a browser in WIB shows 17:57.
 *
 * SQL Server's own offset can't be used to correct it: the server's Windows time zone is set wrong
 * (its clock shows WIB, but SYSDATETIMEOFFSET reports UTC-9 and GETUTCDATE is 16 hours off), so WIB
 * is applied here explicitly.
 *
 * Lists that show such a value as plain text keep using `toISOString().slice(0, 16)` (wall clock,
 * no zone) and need none of this. This is for values sent to the browser as a real instant, which
 * the browser then formats in its own time zone — chat and login times.
 */
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** A WIB wall-clock `datetime` as read by mssql → the real instant, as ISO (with `Z`). */
export function wibToIso(value: Date): string {
	return new Date(value.getTime() - WIB_OFFSET_MS).toISOString();
}
