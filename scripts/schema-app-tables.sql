/*
  Schema for this application's own tables — the `App_*` group.

  Everything else the app reads belongs to the legacy ASP.NET database and is never created
  here. Run this once against a new database (e.g. KELANA) before the first start.

  Safe to re-run: every statement is guarded, and nothing is ever dropped or altered.

  After running this, refill the catalog and create the first administrator:

    npm run db:seed-menu
    ADMIN_USER=admin ADMIN_PASSWORD='...' npm run db:seed-admin

  Reconstructed from `INFORMATION_SCHEMA` (App_User, App_UserSession) and from the queries
  in src/lib/server/repositories/{users,menu,sessions}.ts, which name every column the app
  actually touches.
*/

-- Modul: the top-level catalog entry (Master Data, Sales, Inventory, ...).
IF OBJECT_ID('dbo.App_Modul', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_Modul (
		ModulID  int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_Modul PRIMARY KEY,
		Nama     varchar(100) NOT NULL,
		Icon     varchar(50) NULL,
		Urutan   int NOT NULL CONSTRAINT DF_App_Modul_Urutan DEFAULT (0),
		IsAktif  bit NOT NULL CONSTRAINT DF_App_Modul_IsAktif DEFAULT (1)
	);
END;
GO

-- Sub Modul: one navigable page. `Path` is what hooks.server.ts matches the URL against.
-- GroupLevel: 0 = ungrouped, 1 = Master, 2 = Transaksi, 3 = Report.
IF OBJECT_ID('dbo.App_SubModul', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_SubModul (
		SubModulID  int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_SubModul PRIMARY KEY,
		ModulID     int NOT NULL,
		Nama        varchar(100) NOT NULL,
		Path        varchar(200) NOT NULL,
		GroupLevel  int NOT NULL CONSTRAINT DF_App_SubModul_GroupLevel DEFAULT (0),
		Urutan      int NOT NULL CONSTRAINT DF_App_SubModul_Urutan DEFAULT (0),
		IsAktif     bit NOT NULL CONSTRAINT DF_App_SubModul_IsAktif DEFAULT (1),
		CONSTRAINT FK_App_SubModul_Modul FOREIGN KEY (ModulID)
			REFERENCES dbo.App_Modul (ModulID) ON DELETE CASCADE
	);
END;
GO

-- Divisi: owned by this app (the KELANA database has no legacy Divisi table).
IF OBJECT_ID('dbo.App_Divisi', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_Divisi (
		DivisiID    bigint IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_Divisi PRIMARY KEY,
		Nama        varchar(70) NOT NULL CONSTRAINT UQ_App_Divisi_Nama UNIQUE,
		IsAktif     bit NOT NULL CONSTRAINT DF_App_Divisi_IsAktif DEFAULT (1),
		Urutan      int NOT NULL CONSTRAINT DF_App_Divisi_Urutan DEFAULT (0),
		UserCreate  varchar(50) NULL,
		Created     datetime NULL,
		UserUpdate  varchar(50) NULL,
		Updated     datetime NULL
	);
	INSERT INTO dbo.App_Divisi (Nama, Urutan, UserCreate, Created)
	VALUES ('IT & Sistem', 10, 'schema', GETDATE()), ('Sales', 20, 'schema', GETDATE()),
	       ('Purchasing', 30, 'schema', GETDATE()), ('Gudang', 40, 'schema', GETDATE()),
	       ('Finance & Accounting', 50, 'schema', GETDATE());
END;
GO

-- User accounts. DivisiID points at dbo.App_Divisi (cleared in code when a Divisi is deleted).
IF OBJECT_ID('dbo.App_User', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_User (
		UserID           int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_User PRIMARY KEY,
		UserName         varchar(50) NOT NULL,
		Nama             varchar(50) NULL,
		PasswordHash     nvarchar(255) NULL,
		AvatarColor      nvarchar(10) NULL,
		AvatarUrl        nvarchar(max) NULL,
		DivisiID         bigint NULL,
		IsAdmin          bit NULL CONSTRAINT DF_App_User_IsAdmin DEFAULT (0),
		IsAktif          bit NULL CONSTRAINT DF_App_User_IsAktif DEFAULT (0),
		UserCreate       varchar(50) NULL,
		Created          datetime NULL,
		UserUpdate       varchar(50) NULL,
		Updated          datetime NULL,
		LastLogin        datetime NULL,
		LastLoginFailed  datetime NULL,
		ThemePrefs       nvarchar(500) NULL,
		CONSTRAINT UQ_App_User_UserName UNIQUE (UserName)
	);
END;
GO

-- Appearance preferences (mode, palette, accent, font, sidebar style, corner radius) as one
-- JSON blob rather than a column each: nothing queries them, they are read and written whole,
-- and a new axis in the theme picker then needs no migration. Browsers keep their own copy in
-- localStorage for instant paint; this is what carries the theme to a second device.
IF OBJECT_ID('dbo.App_User', 'U') IS NOT NULL AND COL_LENGTH('dbo.App_User', 'ThemePrefs') IS NULL
BEGIN
	ALTER TABLE dbo.App_User ADD ThemePrefs nvarchar(500) NULL;
END;
GO

-- Sales reports (Summary SO, Piutang & Kredit Limit) show a user their own salesman and the ones
-- under them (mPegawai.Link_UserName / ParentID). Admins and users with this flag see every
-- salesman — the old app's MKT_SU role.
IF OBJECT_ID('dbo.App_User', 'U') IS NOT NULL AND COL_LENGTH('dbo.App_User', 'LihatSemuaSalesman') IS NULL
BEGIN
	ALTER TABLE dbo.App_User ADD LihatSemuaSalesman bit NOT NULL CONSTRAINT DF_App_User_LihatSemuaSalesman DEFAULT (0);
END;
GO

-- Permission model is a single axis: which Sub Modul a user may open. A Modul counts as
-- visible when at least one of its Sub Modul is allowed, so there is no user-to-Modul table.
IF OBJECT_ID('dbo.App_UserMenu', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_UserMenu (
		UserMenuID  int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_UserMenu PRIMARY KEY,
		UserID      int NOT NULL,
		SubModulID  int NOT NULL,
		IsAktif     bit NOT NULL CONSTRAINT DF_App_UserMenu_IsAktif DEFAULT (0),
		UserCreate  varchar(50) NULL,
		Created     datetime NULL,
		UserUpdate  varchar(50) NULL,
		Updated     datetime NULL,
		CONSTRAINT FK_App_UserMenu_User FOREIGN KEY (UserID)
			REFERENCES dbo.App_User (UserID) ON DELETE CASCADE,
		CONSTRAINT FK_App_UserMenu_SubModul FOREIGN KEY (SubModulID)
			REFERENCES dbo.App_SubModul (SubModulID) ON DELETE CASCADE
	);
END;
GO

-- The MERGE in setUserMenu() upserts against this pair, so it has to be unique.
IF OBJECT_ID('dbo.App_UserMenu', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_App_UserMenu'
                     AND object_id = OBJECT_ID('dbo.App_UserMenu'))
BEGIN
	CREATE UNIQUE INDEX IX_App_UserMenu ON dbo.App_UserMenu (UserID, SubModulID);
END;
GO

-- Default menu access per Divisi: the template a new user in that Divisi starts from (and
-- what "Terapkan template divisi" resets a user to). A row means "on"; there is no IsAktif.
-- DivisiID is a dbo.App_Divisi DivisiID; deleting a Divisi clears its rows in code (repositories/divisions.ts).
IF OBJECT_ID('dbo.App_DivisiMenu', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_DivisiMenu (
		DivisiID    bigint NOT NULL,
		SubModulID  int NOT NULL,
		UserCreate  varchar(50) NULL,
		Created     datetime NULL,
		CONSTRAINT PK_App_DivisiMenu PRIMARY KEY (DivisiID, SubModulID),
		CONSTRAINT FK_App_DivisiMenu_SubModul FOREIGN KEY (SubModulID)
			REFERENCES dbo.App_SubModul (SubModulID) ON DELETE CASCADE
	);
END;
GO

-- Login sessions. Keyed by the UUID in the cookie; kept in the database rather than in
-- process memory so an IIS app-pool recycle does not log everyone out.
IF OBJECT_ID('dbo.App_UserSession', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_UserSession (
		SessionID  uniqueidentifier NOT NULL CONSTRAINT PK_App_UserSession PRIMARY KEY,
		UserID     int NOT NULL,
		Created    datetime NULL,
		ExpiresAt  datetime NULL,
		CONSTRAINT FK_App_UserSession_User FOREIGN KEY (UserID)
			REFERENCES dbo.App_User (UserID) ON DELETE CASCADE
	);
END;
GO

IF OBJECT_ID('dbo.App_UserSession', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_App_UserSession_UserID'
                     AND object_id = OBJECT_ID('dbo.App_UserSession'))
BEGIN
	CREATE INDEX IX_App_UserSession_UserID ON dbo.App_UserSession (UserID);
END;
GO

-- Login history: a short, per-user audit trail (device + IP per successful login), separate
-- from App_UserSession on purpose. Sessions now enforce one-device-at-a-time and delete the
-- previous row the moment a new login happens, so by the time someone checks "who logged in
-- while I was away" the evidence in App_UserSession is already gone — overwritten by their
-- own login. This table survives that.
IF OBJECT_ID('dbo.App_LoginHistory', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_LoginHistory (
		LoginID    int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_LoginHistory PRIMARY KEY,
		UserID     int NOT NULL,
		LoginAt    datetime NOT NULL CONSTRAINT DF_App_LoginHistory_LoginAt DEFAULT (GETDATE()),
		IPAddress  varchar(64) NULL,
		UserAgent  nvarchar(300) NULL,
		CONSTRAINT FK_App_LoginHistory_User FOREIGN KEY (UserID)
			REFERENCES dbo.App_User (UserID) ON DELETE CASCADE
	);
END;
GO

IF OBJECT_ID('dbo.App_LoginHistory', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_App_LoginHistory_UserID'
                     AND object_id = OBJECT_ID('dbo.App_LoginHistory'))
BEGIN
	CREATE INDEX IX_App_LoginHistory_UserID ON dbo.App_LoginHistory (UserID, LoginAt DESC);
END;
GO

-- Chat: room messages, private messages, and per-conversation read state, moved out of
-- chat-hub.ts's in-memory arrays so they survive an app-pool recycle or redeploy. Presence
-- and the live SSE connections stay in memory on purpose — "who is online right now" is not
-- something a restart should be expected to remember.
--
-- Sender name/avatar are captured at send time (UserName/AvatarColor/AvatarUrl below) rather
-- than joined live from App_User, matching the behaviour the in-memory version already had:
-- an old message keeps showing the name/avatar as they were when it was sent, even if the
-- sender later changes either. AvatarUrl here is the short `/avatar/<id>?v=...` string, not
-- image bytes, so duplicating it per message costs nothing worth worrying about.
IF OBJECT_ID('dbo.App_ChatMessage', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_ChatMessage (
		MessageID    int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_ChatMessage PRIMARY KEY,
		UserID       int NOT NULL,
		UserName     nvarchar(100) NOT NULL,
		AvatarColor  nvarchar(10) NULL,
		AvatarUrl    nvarchar(300) NULL,
		Message      nvarchar(1000) NOT NULL,
		Created      datetime NOT NULL CONSTRAINT DF_App_ChatMessage_Created DEFAULT (GETDATE()),
		CONSTRAINT FK_App_ChatMessage_User FOREIGN KEY (UserID)
			REFERENCES dbo.App_User (UserID) ON DELETE CASCADE
	);
END;
GO

-- Two FKs to the same table (From/To) can't both cascade — SQL Server rejects that as an
-- ambiguous cascade path. Left as NO ACTION on purpose anyway: a private conversation's
-- history reasonably outlives either participant's account being removed later.
IF OBJECT_ID('dbo.App_ChatDirectMessage', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_ChatDirectMessage (
		DMID             int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_ChatDirectMessage PRIMARY KEY,
		FromUserID       int NOT NULL,
		ToUserID         int NOT NULL,
		FromName         nvarchar(100) NOT NULL,
		FromAvatarColor  nvarchar(10) NULL,
		FromAvatarUrl    nvarchar(300) NULL,
		Message          nvarchar(1000) NOT NULL,
		Created          datetime NOT NULL CONSTRAINT DF_App_ChatDirectMessage_Created DEFAULT (GETDATE()),
		CONSTRAINT FK_App_ChatDirectMessage_From FOREIGN KEY (FromUserID) REFERENCES dbo.App_User (UserID),
		CONSTRAINT FK_App_ChatDirectMessage_To FOREIGN KEY (ToUserID) REFERENCES dbo.App_User (UserID)
	);
END;
GO

-- getDirectMessages() filters on either direction of the pair, so both orderings get an index.
IF OBJECT_ID('dbo.App_ChatDirectMessage', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_App_ChatDirectMessage_From'
                     AND object_id = OBJECT_ID('dbo.App_ChatDirectMessage'))
BEGIN
	CREATE INDEX IX_App_ChatDirectMessage_From ON dbo.App_ChatDirectMessage (FromUserID, ToUserID, Created);
END;
GO

IF OBJECT_ID('dbo.App_ChatDirectMessage', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_App_ChatDirectMessage_To'
                     AND object_id = OBJECT_ID('dbo.App_ChatDirectMessage'))
BEGIN
	CREATE INDEX IX_App_ChatDirectMessage_To ON dbo.App_ChatDirectMessage (ToUserID, FromUserID, Created);
END;
GO

-- When a private message reached the recipient's app (an open tab got it, or the app was opened
-- later) — the second tick, as in WhatsApp. The blue "read" tick needs no column: it comes from
-- the recipient's App_ChatRead.LastReadAt for that conversation.
IF OBJECT_ID('dbo.App_ChatDirectMessage', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.App_ChatDirectMessage', 'DeliveredAt') IS NULL
BEGIN
	ALTER TABLE dbo.App_ChatDirectMessage ADD DeliveredAt datetime NULL;
END;
GO

-- A file or photo sent in chat (attach button, paste, drag and drop). The bytes live on disk as
-- <CHAT_FILES_DIR>\<login user id>\<MMM-yyyy>\<file name> (PathFile = chat:<user>/<MMM-yyyy>/<name>;
-- the first files, /DocFiles/Chat/yyyy/MM/<guid>.<ext>, under DOC_FILES_DIR); a message points at
-- it through FileID. ToUserID NULL = sent in the room, readable by everyone;
-- otherwise only the uploader and ToUserID may download it.
IF OBJECT_ID('dbo.App_ChatFile', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_ChatFile (
		FileID       int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_App_ChatFile PRIMARY KEY,
		UploaderID   int NOT NULL,
		ToUserID     int NULL,
		FileName     nvarchar(255) NOT NULL,
		ContentType  varchar(150) NOT NULL,
		Size         int NOT NULL,
		PathFile     nvarchar(300) NOT NULL,
		Created      datetime NOT NULL CONSTRAINT DF_App_ChatFile_Created DEFAULT (GETDATE())
	);
END;
GO

IF OBJECT_ID('dbo.App_ChatMessage', 'U') IS NOT NULL AND COL_LENGTH('dbo.App_ChatMessage', 'FileID') IS NULL
BEGIN
	ALTER TABLE dbo.App_ChatMessage ADD FileID int NULL;
END;
GO

IF OBJECT_ID('dbo.App_ChatDirectMessage', 'U') IS NOT NULL AND COL_LENGTH('dbo.App_ChatDirectMessage', 'FileID') IS NULL
BEGIN
	ALTER TABLE dbo.App_ChatDirectMessage ADD FileID int NULL;
END;
GO

-- Last-read marker per user per conversation ('room', or the other user's id as text) —
-- replaces the in-memory `lastRead` Map. Upserted via MERGE against this composite key.
IF OBJECT_ID('dbo.App_ChatRead', 'U') IS NULL
BEGIN
	CREATE TABLE dbo.App_ChatRead (
		UserID           int NOT NULL,
		ConversationKey  varchar(50) NOT NULL,
		LastReadAt       datetime NOT NULL,
		CONSTRAINT PK_App_ChatRead PRIMARY KEY (UserID, ConversationKey),
		CONSTRAINT FK_App_ChatRead_User FOREIGN KEY (UserID)
			REFERENCES dbo.App_User (UserID) ON DELETE CASCADE
	);
END;
GO
