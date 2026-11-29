<#
.SYNOPSIS
  Removes orphaned rows from [xdb_collection].[ContactIdentifiersIndex] in each xConnect collection shard,
  driven by OrphanedContactIdentifiers.csv (columns: ContactId, Source).

.NOTES
  - Run with -WhatIf first: it loads the CSV, runs the safety checks and reports counts, deletes nothing.
  - Each shard: CSV -> #OrphanIds (SqlBulkCopy) -> resolve PK keys into #ToDelete (one scan) -> batched deletes by PK.
  - Back up both shard databases first and run in a low-traffic window.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]   $CsvPath,
    [Parameter(Mandatory)] [string[]] $ShardConnectionStrings,   # Shard0 and Shard1
    [int]    $BatchSize = 5000,
    [switch] $WhatIf
)

$ErrorActionPreference = 'Stop'

# ---- 1. Load the CSV into a DataTable (650k rows is fine in memory) ----
$table = New-Object System.Data.DataTable
[void]$table.Columns.Add('ContactId', [guid])
[void]$table.Columns.Add('Source',    [string])

$reader = [System.IO.StreamReader]::new($CsvPath)
try {
    [void]$reader.ReadLine()   # header: ContactId,Source
    $line = 0; $bad = 0
    while ($null -ne ($row = $reader.ReadLine())) {
        $line++
        if ([string]::IsNullOrWhiteSpace($row)) { continue }
        $parts = $row.Split(',', 2)
        $id = [guid]::Empty
        if ($parts.Count -ne 2 -or -not [guid]::TryParse($parts[0].Trim('"'), [ref]$id)) { $bad++; continue }
        [void]$table.Rows.Add($id, $parts[1].Trim().Trim('"'))
    }
} finally { $reader.Dispose() }
Write-Host "Loaded $($table.Rows.Count) rows from CSV ($bad unparseable rows skipped)."

function Invoke-Sql($conn, [string]$sql, [switch]$Scalar) {
    $cmd = $conn.CreateCommand(); $cmd.CommandTimeout = 0; $cmd.CommandText = $sql
    if ($Scalar) { return $cmd.ExecuteScalar() } else { return $cmd.ExecuteNonQuery() }
}

# ---- 2. Safety pass: no listed contact may exist in ANY shard ----
foreach ($cs in $ShardConnectionStrings) {
    $conn = [System.Data.SqlClient.SqlConnection]::new($cs); $conn.Open()
    try {
        Invoke-Sql $conn "CREATE TABLE #OrphanIds (ContactId uniqueidentifier NOT NULL, Source varchar(50) NOT NULL);" | Out-Null
        $bulk = [System.Data.SqlClient.SqlBulkCopy]::new($conn)
        $bulk.DestinationTableName = '#OrphanIds'; $bulk.BatchSize = 50000; $bulk.BulkCopyTimeout = 0
        $bulk.WriteToServer($table)
        Invoke-Sql $conn "CREATE CLUSTERED INDEX IX_O ON #OrphanIds (ContactId, Source);" | Out-Null

        $db = Invoke-Sql $conn "SELECT DB_NAME();" -Scalar
        $live = Invoke-Sql $conn @"
SELECT COUNT(*) FROM #OrphanIds o
WHERE EXISTS (SELECT 1 FROM [xdb_collection].[Contacts] c WHERE c.ContactId = o.ContactId);
"@ -Scalar
        if ($live -gt 0) { throw "[$db] $live listed ContactIds still exist in [xdb_collection].[Contacts]. Aborting - nothing deleted." }
        Write-Host "[$db] Safety check passed: none of the listed contacts exist in this shard."
    } finally { $conn.Dispose() }
}

# ---- 3. Delete per shard ----
foreach ($cs in $ShardConnectionStrings) {
    $conn = [System.Data.SqlClient.SqlConnection]::new($cs); $conn.Open()
    try {
        $db = Invoke-Sql $conn "SELECT DB_NAME();" -Scalar

        Invoke-Sql $conn "CREATE TABLE #OrphanIds (ContactId uniqueidentifier NOT NULL, Source varchar(50) NOT NULL);" | Out-Null
        $bulk = [System.Data.SqlClient.SqlBulkCopy]::new($conn)
        $bulk.DestinationTableName = '#OrphanIds'; $bulk.BatchSize = 50000; $bulk.BulkCopyTimeout = 0
        $bulk.WriteToServer($table)
        Invoke-Sql $conn "CREATE CLUSTERED INDEX IX_O ON #OrphanIds (ContactId, Source);" | Out-Null

        # ContactId is not the leading key of the index table, so resolve the PK (Identifier, Source) once
        Invoke-Sql $conn @"
SELECT IDENTITY(int,1,1) AS RowId, cii.Identifier, cii.Source
INTO   #ToDelete
FROM   [xdb_collection].[ContactIdentifiersIndex] cii
JOIN   #OrphanIds o ON o.ContactId = cii.ContactId AND o.Source = cii.Source;
CREATE CLUSTERED INDEX IX_T ON #ToDelete (RowId);
"@ | Out-Null

        $total = [int](Invoke-Sql $conn "SELECT COUNT(*) FROM #ToDelete;" -Scalar)
        Write-Host "[$db] $total ContactIdentifiersIndex rows match the CSV."
        if ($WhatIf -or $total -eq 0) { continue }

        $deleted = 0
        for ($start = 1; $start -le $total; $start += $BatchSize) {
            $end = $start + $BatchSize - 1
            $n = Invoke-Sql $conn @"
DELETE cii
FROM   [xdb_collection].[ContactIdentifiersIndex] cii
JOIN   #ToDelete d ON d.Identifier = cii.Identifier AND d.Source = cii.Source
WHERE  d.RowId BETWEEN $start AND $end;
"@
            $deleted += $n
            Write-Host ("[{0}] Deleted {1:N0} / {2:N0}" -f $db, $deleted, $total)
        }

        $left = Invoke-Sql $conn @"
SELECT COUNT(*) FROM [xdb_collection].[ContactIdentifiersIndex] cii
JOIN #OrphanIds o ON o.ContactId = cii.ContactId AND o.Source = cii.Source;
"@ -Scalar
        Write-Host "[$db] Done. Deleted $deleted. Remaining matches: $left"
    } finally { $conn.Dispose() }
}
