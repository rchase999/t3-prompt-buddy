# Makes the T3 Code shortcuts (desktop, Start menu, taskbar) open T3 Code with the buddy.
# If his folder is ever deleted, the same shortcuts open plain T3 Code again.
param($folder, $exe, $places = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('Programs'),
  "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned"
))
$open = "$folder\open.mjs"
$arguments = "/c if exist `"$open`" (set ELECTRON_RUN_AS_NODE=1& start `"`" `"$exe`" `"$open`" auto) else start `"`" `"$exe`""
$shell = New-Object -ComObject Shell.Application
$places = $places | Where-Object { $_ } # a folder this computer does not have comes back empty
foreach ($file in Get-ChildItem -LiteralPath $places -Recurse -Filter *.lnk -ErrorAction Ignore) {
  $link = $shell.Namespace($file.DirectoryName).ParseName($file.Name).GetLink
  $icon = ''
  [void]$link.GetIconLocation([ref]$icon)
  $plain = $link.Path -eq $exe -and -not $link.Arguments
  $ours = $link.Path -eq $env:ComSpec -and $icon -eq $exe
  # Windows only gives back the first 259 characters of the arguments.
  $done = $ours -and $arguments.StartsWith($link.Arguments)
  if (-not ($plain -or $ours) -or $done) { continue }
  $link.Path = $env:ComSpec
  $link.Arguments = $arguments
  $link.ShowCommand = 7 # minimised, so no black window pops up
  $link.SetIconLocation($exe, 0)
  $link.Save()
}
