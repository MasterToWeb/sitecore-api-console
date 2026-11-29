<#
  Equivalent of:
    (Shard0.ContactIdentifiersIndex UNION Shard1.ContactIdentifiersIndex)
    EXCEPT
    (Shard0.ContactIdentifiers UNION Shard1.ContactIdentifiers)
  on (ContactId, Source), using SQL Server's default case-insensitive, trailing-space-insensitive comparison.
  With -Reverse, finds the opposite: ContactIdentifiers rows that have no ContactIdentifiersIndex row.
#>
param(
    [string]$Folder = $PSScriptRoot,
    [switch]$Reverse,
    [string]$Output = (Join-Path $PSScriptRoot $(if ($Reverse) { 'IdentifiersWithoutIndex.csv' } else { 'OrphanedContactIdentifiers.csv' }))
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName Microsoft.VisualBasic

$indexFiles = 'Shard0ContactIdentifiersIndex.csv', 'Shard1ContactIdentifiersIndex.csv'
$identifierFiles = 'Shard0ContactIdentifiers.csv', 'Shard1ContactIdentifiers.csv'

function Add-Keys {
    param([string]$Path, [System.Collections.Generic.HashSet[string]]$Target)

    $parser = [Microsoft.VisualBasic.FileIO.TextFieldParser]::new($Path)
    $parser.SetDelimiters(',')
    $parser.HasFieldsEnclosedInQuotes = $true
    $idCol = 0; $srcCol = 1
    $rows = 0; $skipped = 0; $first = $true
    $guid = [guid]::Empty
    try {
        while (-not $parser.EndOfData) {
            $fields = $parser.ReadFields()
            if ($first) {
                $first = $false
                $columns = @{}
                for ($i = 0; $i -lt $fields.Count; $i++) { $columns[$fields[$i].Trim().TrimStart([char]0xFEFF)] = $i }
                if ($columns.ContainsKey('ContactId') -and $columns.ContainsKey('Source')) {
                    $idCol = $columns['ContactId']; $srcCol = $columns['Source']
                    continue
                }
            }
            $rows++
            if ($fields.Count -le [Math]::Max($idCol, $srcCol) -or -not [guid]::TryParse($fields[$idCol].Trim(), [ref]$guid)) {
                $skipped++
                continue
            }
            [void]$Target.Add($guid.ToString() + '|' + $fields[$srcCol].TrimEnd())
        }
    }
    finally {
        $parser.Close()
    }
    Write-Host ("  {0}: {1:N0} rows, {2:N0} skipped (no valid ContactId)" -f (Split-Path $Path -Leaf), $rows, $skipped)
}

$comparer = [StringComparer]::OrdinalIgnoreCase
$identifiers = [System.Collections.Generic.HashSet[string]]::new($comparer)
$index = [System.Collections.Generic.HashSet[string]]::new($comparer)

Write-Host 'Reading ContactIdentifiers...'
foreach ($file in $identifierFiles) { Add-Keys -Path (Join-Path $Folder $file) -Target $identifiers }

Write-Host 'Reading ContactIdentifiersIndex...'
foreach ($file in $indexFiles) { Add-Keys -Path (Join-Path $Folder $file) -Target $index }
$indexCount = $index.Count
$identifierCount = $identifiers.Count

if ($Reverse) {
    $orphaned = $identifiers
    $orphaned.ExceptWith($index)
}
else {
    $orphaned = $index
    $orphaned.ExceptWith($identifiers)
}

$quote = { param($v) '"' + $v.Replace('"', '""') + '"' }
$contacts = [System.Collections.Generic.HashSet[string]]::new($comparer)
$writer = [System.IO.StreamWriter]::new($Output, $false, [System.Text.UTF8Encoding]::new($false))
try {
    $writer.WriteLine('ContactId,Source')
    foreach ($key in $orphaned) {
        $sep = $key.IndexOf('|')
        $contactId = $key.Substring(0, $sep)
        [void]$contacts.Add($contactId)
        $writer.WriteLine((& $quote $contactId) + ',' + (& $quote $key.Substring($sep + 1)))
    }
}
finally {
    $writer.Close()
}

Write-Host ''
Write-Host ("Distinct (ContactId, Source) in ContactIdentifiersIndex: {0:N0}" -f $indexCount)
Write-Host ("Distinct (ContactId, Source) in ContactIdentifiers:      {0:N0}" -f $identifierCount)
$label = if ($Reverse) { 'identifiers without index entries' } else { 'index entries without identifiers' }
Write-Host ("Rows returned ({0}): {1:N0}" -f $label, $orphaned.Count)
Write-Host ("Distinct contacts affected: {0:N0}" -f $contacts.Count)
Write-Host "Results written to $Output"
