# らくらく営農日誌 Next — 静的 Tailwind CSS 再ビルドスクリプト
# index.html / partials / js 配下で使用されている Tailwind クラスを抽出し、
# css/tailwind.compiled.css を再生成します（Chrome が必要です）。
$ErrorActionPreference = 'Stop'
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
$base = Split-Path -Parent $PSScriptRoot

$sources = @((Join-Path $base 'index.html'))
$sources += (Get-ChildItem (Join-Path $base 'js') -Recurse -Filter '*.js').FullName

$allText = ($sources | ForEach-Object { [System.IO.File]::ReadAllText($_, $utf8NoBom) }) -join "`n"
$tokens = [System.Collections.Generic.HashSet[string]]::new()
[regex]::Matches($allText, '([a-zA-Z0-9_:\-\/\[\]\.\#\(\)]+)') | ForEach-Object {
  $t = $_.Groups[1].Value
  if ($t -match '^(?:sm:|md:|lg:|xl:|dark:|hover:|focus:|active:|print:|no-print|flex|grid|hidden|block|inline|table|w-|h-|min-|max-|p-|px-|py-|pt-|pb-|pl-|pr-|m-|mx-|my-|mt-|mb-|ml-|mr-|gap-|space-|text-|font-|leading-|tracking-|bg-|border|rounded|shadow|opacity|z-|fixed|absolute|relative|sticky|inset|top-|right-|bottom-|left-|overflow|items-|justify-|self-|col-|row-|shrink|grow|cursor|transition|animate|backdrop|whitespace|truncate|object-|aspect-)') {
    [void]$tokens.Add($t)
  }
}

$tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("einou_tw_" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null
try {
  $probeHtml = Join-Path $tmpDir 'tw.html'
  $profDir = Join-Path $tmpDir 'prof'
  $outHtml = Join-Path $tmpDir 'out.html'
  $tokenStr = ($tokens | Sort-Object) -join ' '
  $html = @"
<!DOCTYPE html>
<html><head><meta charset="UTF-8"><script src="https://cdn.tailwindcss.com"></script></head>
<body>
  <div class="$tokenStr"></div>
  <div id="tw-dump"></div>
  <script>
    setTimeout(() => {
      document.getElementById('tw-dump').textContent = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    }, 1500);
  </script>
</body></html>
"@
  [System.IO.File]::WriteAllText($probeHtml, $html, $utf8NoBom)

  $chrome = @('C:\Program Files\Google\Chrome\Application\chrome.exe', '/usr/bin/google-chrome') | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { throw 'Chrome executable not found.' }
  $url = 'file:///' + $probeHtml.Replace('\', '/')
  Start-Process -FilePath $chrome -ArgumentList @('--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', "--user-data-dir=`"$profDir`"", '--virtual-time-budget=6000', '--dump-dom', $url) -RedirectStandardOutput $outHtml -Wait -NoNewWindow

  $dom = [System.IO.File]::ReadAllText($outHtml, $utf8NoBom)
  $m = [regex]::Match($dom, '<div id="tw-dump">([\s\S]*?)</div>')
  if (-not $m.Success -or $m.Groups[1].Value.Length -lt 1000) { throw 'Failed to compile Tailwind CSS.' }
  $css = [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
  $dest = Join-Path $base 'css\tailwind.compiled.css'
  [System.IO.File]::WriteAllText($dest, $css, $utf8NoBom)
  Write-Output "Compiled $($tokens.Count) tokens -> $dest ($($css.Length) bytes)"
} finally {
  if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
