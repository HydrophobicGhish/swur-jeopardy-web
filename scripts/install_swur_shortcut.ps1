$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$launcherPath = Join-Path $projectRoot "scripts\launch_swur_jeopardy.cmd"
$iconPath = Join-Path $projectRoot "assets\swur-jeopardy.ico"
$startMenuPrograms = [Environment]::GetFolderPath("Programs")
$shortcutPath = Join-Path $startMenuPrograms "SWuR Jeopardy.lnk"

if (-not (Test-Path -LiteralPath $launcherPath)) {
    throw "Could not find SWuR Jeopardy launcher: $launcherPath"
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $launcherPath
$shortcut.WorkingDirectory = $projectRoot
$shortcut.Description = "Open SWuR Jeopardy"

if (Test-Path -LiteralPath $iconPath) {
    $shortcut.IconLocation = $iconPath
} else {
    $shortcut.IconLocation = "$env:SystemRoot\System32\shell32.dll,165"
}

$shortcut.Save()

Write-Host "Installed SWuR Jeopardy Start Menu shortcut:"
Write-Host "  $shortcutPath"
