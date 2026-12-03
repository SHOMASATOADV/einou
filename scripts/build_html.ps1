$ErrorActionPreference = 'Stop'
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$root = Split-Path $PSScriptRoot -Parent
$pDir = Join-Path $root "partials"

$html = [System.IO.File]::ReadAllText((Join-Path $pDir "layout.html"), $utf8NoBom)
$map = @{
  "{{HEADER}}"       = "header.html"
  "{{TAB_INPUT}}"    = "tab-input.html"
  "{{TAB_GIS}}"      = "tab-gis.html"
  "{{TAB_RESOURCE}}" = "tab-resource.html"
  "{{TAB_REPORT}}"   = "tab-report.html"
  "{{TAB_SETTINGS}}" = "tab-settings.html"
  "{{MODALS}}"       = "modals.html"
}

foreach ($k in $map.Keys) {
  $part = [System.IO.File]::ReadAllText((Join-Path $pDir $map[$k]), $utf8NoBom)
  $html = $html.Replace($k, $part)
}

$html = $html.Replace("`r`n", "`n")
if (-not $html.EndsWith("`n")) { $html += "`n" }
$outPath = Join-Path $root "index.html"
[System.IO.File]::WriteAllText($outPath, $html, $utf8NoBom)
Write-Output "Built index.html from partials/ ($($html.Length) chars)."
