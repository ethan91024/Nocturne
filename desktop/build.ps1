# 重新產生 夜行事務所.exe（改了 Program.cs 或圖示才需要）。用 Windows 內建的編譯器，不用安裝東西。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
# 像素眼球主管
$art = '................', 'p...wwwwwwww...p', 'pp.wwwwwwwwww.pp', 'pppwwggggggwwppp', 'pppwggrrrrggwppp', '.ppwgrrkkrrgwpp.', '.pwwgrwkkrrgwwp.', '..wwgrrkkrrgww..', '..wwgrrkkrrgww..', '..wwggrrrrggww..', '...wwggggggwgw..', '...wwwwwwwwwg...', '....wwwwwwww....', '.....wwwwww.....', '.....pp..pp.....', '....ppp..ppp....'
$colors = @{ p = '#8a5a92'; w = '#f1e8ea'; g = '#e8b83a'; r = '#d8543e'; k = '#1a1626' }
$pngs = foreach ($size in 16, 32, 48, 64, 256) {
  $bmp = New-Object Drawing.Bitmap $size, $size; $g = [Drawing.Graphics]::FromImage($bmp); $u = $size / 16
  for ($y = 0; $y -lt 16; $y++) { for ($x = 0; $x -lt 16; $x++) { $c = [string]$art[$y][$x]; if ($c -ne '.') { $brush = New-Object Drawing.SolidBrush ([Drawing.ColorTranslator]::FromHtml($colors[$c])); $g.FillRectangle($brush, $x * $u, $y * $u, $u, $u); $brush.Dispose() } } }
  $m = New-Object IO.MemoryStream; $bmp.Save($m, [Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); , @($size, $m.ToArray())
}
$ico = Join-Path $PSScriptRoot 'icon.ico'; $w = New-Object IO.BinaryWriter ([IO.File]::Create($ico)); $at = 6 + 16 * $pngs.Count
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$pngs.Count)
foreach ($p in $pngs) { $s = [byte]($p[0] % 256); $w.Write($s); $w.Write($s); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$p[1].Length); $w.Write([uint32]$at); $at += $p[1].Length }
foreach ($p in $pngs) { $w.Write([byte[]]$p[1]) }; $w.Close()
$lib = Join-Path $PSScriptRoot 'lib'; $out = Join-Path (Split-Path $PSScriptRoot) '夜行事務所.exe'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize "/out:$out" "/win32icon:$ico" "/win32manifest:$PSScriptRoot\app.manifest" "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" /r:System.Windows.Forms.dll /r:System.Drawing.dll "$PSScriptRoot\Program.cs"
if ($LASTEXITCODE) { throw '編譯失敗' }
