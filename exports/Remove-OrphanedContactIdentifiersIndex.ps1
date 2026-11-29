<#
.SYNOPSIS
  Removes orphaned rows from xdb_collection.ContactIdentifiersIndex on each xDB collection shard.

.DESCRIPTION
  For each shard database:
    1. Bulk-loads OrphanedContactIdentifiers.csv (ContactId, Source) into a staging table.
    2. Counts matching ContactIdentifiersIndex rows (dry run stops here).
    3. With -Execute: copies the matching rows to a timestamped backup table, then deletes them in batches.
  Rows are matched on (ContactId, Source), exactly as returned by the support query, and are skipped if a matching
  ContactIdentifiers row now exists on that shard.

.EXAMPLE
  .\Remove-OrphanedContactIdentifiersIndex.ps1 -Server myserver.database.windows.net `
      -Databases 'YourDB_Sitecore_Xdb.Collection.Shard0','YourDB_Sitecore_Xdb.Collection.Shard1'

.EXAMPLE
  .\Remove-OrphanedContactIdentifiersIndex.ps1 -Server myserver.database.windows.net `
      -Databases 'YourDB_Sitecore_Xdb.Collection.Shard0','YourDB_Sitecore_Xdb.Collection.Shard1' -Execute
#>
param(
    [Parameter(Mandatory)][string]$Server,
    [Parameter(Mandatory)][string[]]$Databases,
    [string]$CsvPath = (Join-Path $PSScriptRoot 'OrphanedContactIdentifiers.csv'),
    [int]$BatchSize = 5000,
    [int]$DelayMs = 250,
    [switch]$Execute,
    [System.Management.Automation.PSCredential]$Credential = (Get-Credential -Message 'SQL login for the xDB collection shards')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Data, Microsoft.VisualBasic

$stageTable = 'dbo.Orphaned_ContactIdentifiersIndex_Stage'
$matchSql = @"
FROM xdb_collection.ContactIdentifiersIndex AS i
INNER JOIN $stageTable AS s ON s.ContactId = i.ContactId AND s.Source = i.Source
WHERE NOT EXISTS (SELECT 1 FROM xdb_collection.ContactIdentifiers AS ci WHERE ci.ContactId = i.ContactId AND ci.Source = i.Source)
"@

function Open-Connection([string]$Database) {
    # Indexer keywords, because PowerShell treats property assignment on this dictionary type as a new key.
    $builder = [System.Data.SqlClient.SqlConnectionStringBuilder]::new()
    $builder['Data Source'] = $Server
    $builder['Initial Catalog'] = $Database
    $builder['Encrypt'] = $true
    $builder['Connect Timeout'] = 30
    $password = $Credential.Password.Copy()
    $password.MakeReadOnly()
    $connection = [System.Data.SqlClient.SqlConnection]::new($builder.ConnectionString, [System.Data.SqlClient.SqlCredential]::new($Credential.UserName, $password))
    $connection.Open()
    $connection
}

function Invoke-Sql($Connection, [string]$Sql, [switch]$Scalar) {
    $command = $Connection.CreateCommand()
    $command.CommandText = $Sql
    $command.CommandTimeout = 600
    if ($Scalar) { $command.ExecuteScalar() } else { $command.ExecuteNonQuery() }
}

# ---------- Load CSV once ----------
Write-Host "Reading $CsvPath..."
$table = [System.Data.DataTable]::new()
[void]$table.Columns.Add('ContactId', [guid])
[void]$table.Columns.Add('Source', [string])

$parser = [Microsoft.VisualBasic.FileIO.TextFieldParser]::new($CsvPath)
$parser.SetDelimiters(',')
$parser.HasFieldsEnclosedInQuotes = $true
[void]$parser.ReadFields()  # header
$guid = [guid]::Empty
try {
    while (-not $parser.EndOfData) {
        $fields = $parser.ReadFields()
        if ([guid]::TryParse($fields[0], [ref]$guid)) { [void]$table.Rows.Add($guid, $fields[1]) }
        if ($table.Rows.Count % 50000 -eq 0) { Write-Progress -Activity 'Reading CSV' -Status ("{0:N0} rows" -f $table.Rows.Count) }
    }
}
finally {
    $parser.Close()
    Write-Progress -Activity 'Reading CSV' -Completed
}
Write-Host ("  {0:N0} (ContactId, Source) pairs loaded." -f $table.Rows.Count)

# ---------- Process each shard ----------
foreach ($database in $Databases) {
    Write-Host ''
    Write-Host "=== $database ===" -ForegroundColor Cyan
    $connection = Open-Connection $database
    try {
        # Copy column types and collation from the real table so the join compares like-for-like.
        Invoke-Sql $connection "DROP TABLE IF EXISTS $stageTable; SELECT TOP 0 ContactId, Source INTO $stageTable FROM xdb_collection.ContactIdentifiersIndex;" | Out-Null

        $bulk = [System.Data.SqlClient.SqlBulkCopy]::new($connection)
        $bulk.DestinationTableName = $stageTable
        $bulk.BatchSize = 10000
        $bulk.BulkCopyTimeout = 0
        $bulk.NotifyAfter = 20000
        [void]$bulk.ColumnMappings.Add('ContactId', 'ContactId')
        [void]$bulk.ColumnMappings.Add('Source', 'Source')
        $total = $table.Rows.Count
        $bulk.add_SqlRowsCopied({ param($s, $e) Write-Progress -Activity "Uploading to $database" -Status ("{0:N0} / {1:N0}" -f $e.RowsCopied, $total) -PercentComplete ($e.RowsCopied * 100 / $total) })
        $bulk.WriteToServer($table)
        $bulk.Close()
        Write-Progress -Activity "Uploading to $database" -Completed
        Invoke-Sql $connection "CREATE CLUSTERED INDEX IX_Stage ON $stageTable (ContactId, Source);" | Out-Null

        $matched = [int](Invoke-Sql $connection "SELECT COUNT_BIG(*) $matchSql" -Scalar)
        Write-Host ("  Matching ContactIdentifiersIndex rows: {0:N0}" -f $matched)

        if (-not $Execute) {
            Write-Host '  Dry run: nothing deleted. Re-run with -Execute to delete.' -ForegroundColor Yellow
            continue
        }
        if ($matched -eq 0) { continue }

        $answer = Read-Host "  Type DELETE to remove $matched rows from $database"
        if ($answer -cne 'DELETE') {
            Write-Host '  Skipped.' -ForegroundColor Yellow
            continue
        }

        $backupTable = 'dbo.ContactIdentifiersIndex_Backup_' + (Get-Date -Format 'yyyyMMdd_HHmmss')
        $backedUp = Invoke-Sql $connection "SELECT i.* INTO $backupTable $matchSql;"
        Write-Host ("  Backed up {0:N0} rows to {1}" -f $backedUp, $backupTable)

        $deleted = 0
        do {
            $rows = Invoke-Sql $connection "DELETE TOP ($BatchSize) i $matchSql;"
            $deleted += $rows
            Write-Progress -Activity "Deleting from $database" -Status ("{0:N0} / {1:N0}" -f $deleted, $matched) -PercentComplete ([Math]::Min(100, $deleted * 100 / $matched))
            if ($rows -gt 0 -and $DelayMs -gt 0) { Start-Sleep -Milliseconds $DelayMs }
        } while ($rows -gt 0)
        Write-Progress -Activity "Deleting from $database" -Completed
        Write-Host ("  Deleted {0:N0} rows. Backup kept in {1}." -f $deleted, $backupTable) -ForegroundColor Green
    }
    finally {
        Invoke-Sql $connection "DROP TABLE IF EXISTS $stageTable;" | Out-Null
        $connection.Close()
    }
}
