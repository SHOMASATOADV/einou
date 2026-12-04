# らくらく営農日誌 Next — 単一HTMLバンドル生成スクリプト (RF-24)
param(
  [string]$OutPath = ''
)
$base = Split-Path -Parent $PSScriptRoot
if (-not $OutPath) {
  $OutPath = Join-Path $base 'dist\rakuraku_einou_standalone.html'
}
$outDir = Split-Path -Parent $OutPath
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }

$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$indexPath = Join-Path $base 'index.html'
$html = [System.IO.File]::ReadAllText($indexPath, $utf8NoBom)

# 1. index.html 内のすべてのローカル <link rel="stylesheet" href="./..."> をインライン <style> 化
$html = [regex]::Replace($html, '<link\s+rel=["\'']stylesheet["\'']\s+href=["\''](\./[^"\'']+)["\'']\s*/?>', {
  param($m)
  $rel = $m.Groups[1].Value.TrimStart('./').Replace('/', '\')
  $full = Join-Path $base $rel
  if (Test-Path $full) {
    $css = [System.IO.File]::ReadAllText($full, $utf8NoBom)
    return '<style>' + [Environment]::NewLine + $css + [Environment]::NewLine + '</style>'
  }
  return $m.Value
})

# 2. index.html 内のすべてのローカル <script src="./..."> (vendor/js) を順番通りインライン化
$html = [regex]::Replace($html, '<script\s+src=["\''](\./[^"\'']+)["\'']>\s*</script>', {
  param($m)
  $rel = $m.Groups[1].Value.TrimStart('./').Replace('/', '\')
  $full = Join-Path $base $rel
  if (Test-Path $full) {
    $code = [System.IO.File]::ReadAllText($full, $utf8NoBom)
    return '<script>' + [Environment]::NewLine + $code + [Environment]::NewLine + '</script>'
  }
  return $m.Value
})

[System.IO.File]::WriteAllText($OutPath, $html, $utf8NoBom)
Write-Output ("Bundle generated: $OutPath (" + $html.Length + " bytes)")
