# Offers to restart T3 Code, because he can only join it while it starts. Closes it only after an OK,
# and only the way its own X button does. Exit code 0 means it is closed and can be opened again.
param($exe)
$ErrorActionPreference = 'Stop' # if asking goes wrong, nothing may be closed
Add-Type -AssemblyName System.Windows.Forms
$top = New-Object Windows.Forms.Form -Property @{ TopMost = $true }
$say = "I'm installed! T3 Code only lets me in when it starts, though.`n`nPress OK and I'll restart it for you now. Anything an agent is busy with would stop.`n`nPress Cancel and I'll be there the next time you open it."
# Not Yes and No: those also answer to a typed y or n, and this can come up in the middle of a sentence.
if ([Windows.Forms.MessageBox]::Show($top, $say, 'Buddy', 'OKCancel', 'None', 'Button2') -ne 'OK') { exit 1 }
$open = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $exe -and $_.CommandLine -notmatch '--type=|--require|\.[cm]js' })
if ($open.Count -eq 0) { exit 0 } # closed by hand in the meantime
if ($open.Count -ne 1 -or $open[0].CommandLine -match '--remote-debugging-port') { exit 1 } # the second: he is already in
$app = Get-Process -Id $open[0].ProcessId -ErrorAction Ignore
if (-not $app) { exit 0 }
# Again and again, because a thread in its own window is closed first.
for ($i = 0; $i -lt 60 -and -not $app.HasExited; $i++) {
  try {
    $app.Refresh()
    [void]$app.CloseMainWindow()
  } catch {} # it closed at this very moment
  [void]$app.WaitForExit(2000)
}
if (-not $app.HasExited) { exit 1 }
