param(
    [string]$OutputPath,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoRootUri = [System.Uri]($repoRoot.TrimEnd('\') + '\')
if ([string]::IsNullOrWhiteSpace($OutputPath)) {
    $OutputPath = Join-Path $repoRoot 'StudyAI-package.zip'
} elseif (-not [System.IO.Path]::IsPathRooted($OutputPath)) {
    $OutputPath = Join-Path $repoRoot $OutputPath
}
$OutputPath = [System.IO.Path]::GetFullPath($OutputPath)
if ((Test-Path -LiteralPath $OutputPath) -and -not $Force) {
    throw "Archive already exists: $OutputPath. Choose another OutputPath or pass -Force."
}

$excludedDirectories = @('.git', '.venv', 'node_modules', 'dist', '__pycache__')
$stagingRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("studyai-package-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stagingRoot | Out-Null

try {
    $pending = [System.Collections.Generic.Stack[System.IO.DirectoryInfo]]::new()
    $pending.Push((Get-Item -LiteralPath $repoRoot))

    while ($pending.Count -gt 0) {
        $directory = $pending.Pop()
        foreach ($file in Get-ChildItem -LiteralPath $directory.FullName -File -Force) {
            $relativeUri = $repoRootUri.MakeRelativeUri([System.Uri]$file.FullName)
            $relativePath = [System.Uri]::UnescapeDataString($relativeUri.ToString()).Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            if ([System.IO.Path]::GetFullPath($file.FullName) -eq $OutputPath) { continue }
            if ($file.Name -match '^\.env(?:\..+)?$' -and $file.Name -ne '.env.example') { continue }
            if ($file.Name -ieq 'studyai-local.json') { continue }
            if ($file.Name -match '(?i).*(firebase|service[-_]?account).*\.json$') { continue }

            $destination = Join-Path $stagingRoot $relativePath
            $destinationDirectory = Split-Path -Parent $destination
            New-Item -ItemType Directory -Path $destinationDirectory -Force | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $destination
        }

        foreach ($child in Get-ChildItem -LiteralPath $directory.FullName -Directory -Force) {
            if ($excludedDirectories -notcontains $child.Name) {
                $pending.Push($child)
            }
        }
    }

    $outputDirectory = Split-Path -Parent $OutputPath
    New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
    if (Test-Path -LiteralPath $OutputPath) { Remove-Item -LiteralPath $OutputPath -Force }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory(
        $stagingRoot,
        $OutputPath,
        [System.IO.Compression.CompressionLevel]::Optimal,
        $false
    )

    $archive = [System.IO.Compression.ZipFile]::OpenRead($OutputPath)
    try {
        $unsafeEntries = @(
            foreach ($entry in $archive.Entries) {
                $entryPath = $entry.FullName.Replace('\\', '/')
                $fileName = [System.IO.Path]::GetFileName($entryPath)
                $pathParts = $entryPath.Split('/')
                $isForbiddenEnv = $fileName -match '^\.env(?:\..+)?$' -and $fileName -ne '.env.example'
                $isForbiddenCredential = $fileName -match '(?i).*(firebase|service[-_]?account).*\.json$'
                $isLocalDatabase = $fileName -ieq 'studyai-local.json'
                $isExcludedDirectory = @($pathParts | Where-Object { $_ -in @('.venv', 'node_modules', 'dist') }).Count -gt 0
                if ($isForbiddenEnv -or $isForbiddenCredential -or $isLocalDatabase -or $isExcludedDirectory) {
                    $entry.FullName
                }
            }
        )
    } finally {
        $archive.Dispose()
    }

    if ($unsafeEntries.Count -gt 0) {
        Remove-Item -LiteralPath $OutputPath -Force
        throw "Archive contains files that must not be shared: $($unsafeEntries -join ', ')"
    }

    $archiveSize = (Get-Item -LiteralPath $OutputPath).Length
    $archiveSizeMB = [Math]::Round($archiveSize / 1MB, 2)
    Write-Host "Created $OutputPath ($archiveSizeMB MB)"
} finally {
    if (Test-Path -LiteralPath $stagingRoot) {
        Remove-Item -LiteralPath $stagingRoot -Recurse -Force
    }
}
