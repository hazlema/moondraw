# Windows runner only. Exercise the shipped launcher, its child and WebView2.
$ErrorActionPreference = 'Stop'
$archive = Get-Item (Join-Path $PSScriptRoot '..\dist\releases\MoonDraw-v*-windows-x64.zip')
if (@($archive).Count -ne 1) { throw 'Expected exactly one Windows release.' }
$temp = Join-Path ([IO.Path]::GetTempPath()) ("MoonDraw check " + [guid]::NewGuid())
New-Item -ItemType Directory -Path $temp | Out-Null
try {
    $client = 'Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
    $keys = @("HKLM:\SOFTWARE\WOW6432Node\$client", "HKCU:\Software\$client")
    $version = Get-ItemPropertyValue -Path $keys -Name pv -ErrorAction SilentlyContinue
    if (!$version -and $env:GITHUB_ACTIONS -eq 'true') {
        $installer = Join-Path $temp 'WebView2Setup.exe'
        Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $installer
        $signature = Get-AuthenticodeSignature $installer
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'CN=Microsoft Corporation,') {
            throw 'Could not verify the Microsoft WebView2 installer.'
        }
        $setup = Start-Process $installer -ArgumentList '/silent', '/install' -PassThru -Wait
        if ($setup.ExitCode -ne 0) { throw "WebView2 installer failed ($($setup.ExitCode))." }
    }
    Expand-Archive -LiteralPath $archive.FullName -DestinationPath $temp
    $env:MOONDRAW_DESKTOP_PORT = '0'
    $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $temp 'profile'
    $app = Start-Process (Join-Path $temp 'MoonDraw\MoonDraw.exe') -WorkingDirectory $temp -PassThru
    try {
        $deadline = [datetime]::UtcNow.AddSeconds(45)
        do {
            Start-Sleep -Milliseconds 250
            $app.Refresh()
            if ($app.HasExited) { throw "MoonDraw exited early ($($app.ExitCode))." }
            if ($app.MainWindowTitle -like 'Starling.svg *MoonDraw') { break }
            if ([datetime]::UtcNow -gt $deadline) { throw "Editor never loaded. Window title was '$($app.MainWindowTitle)'." }
        } while ($true)
        Write-Output "Loaded $($app.MainWindowTitle)"
        if (!$app.CloseMainWindow() -or !$app.WaitForExit(10000) -or $app.ExitCode -ne 0) {
            throw 'MoonDraw did not close cleanly.'
        }
    } finally {
        if (!$app.HasExited) { $app.Kill($true) }
    }
} finally {
    # The hosted runner is ephemeral. WebView2 can keep its profile open briefly.
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
}
