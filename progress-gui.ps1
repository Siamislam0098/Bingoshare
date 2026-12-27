param(
  [Parameter(Mandatory = $true)]
  [string]$FilePath,
  [string]$Expiry = "1h"
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$projectDir = $PSScriptRoot
$script:currentLink = ""
$script:uploadDone = $false
$script:progressPct = 0.0
$script:barColor = [System.Drawing.Color]::FromArgb(234, 88, 12)

$bgApp    = [System.Drawing.Color]::FromArgb(14, 14, 17)
$bgPanel  = [System.Drawing.Color]::FromArgb(24, 24, 29)
$bgField  = [System.Drawing.Color]::FromArgb(19, 19, 23)
$line     = [System.Drawing.Color]::FromArgb(48, 48, 58)
$fg       = [System.Drawing.Color]::FromArgb(244, 244, 248)
$muted    = [System.Drawing.Color]::FromArgb(148, 163, 184)
$okBg     = [System.Drawing.Color]::FromArgb(20, 63, 39)
$okFg     = [System.Drawing.Color]::FromArgb(134, 239, 172)

$fileInfo = Get-Item -LiteralPath $FilePath -ErrorAction SilentlyContinue
$sizeMB = if ($fileInfo) { "{0:N2} MB" -f ($fileInfo.Length / 1MB) } else { "" }

$form = New-Object System.Windows.Forms.Form
$form.Text = "BingoShare"
$form.ClientSize = New-Object System.Drawing.Size(490, 246)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.BackColor = $bgApp
$form.ForeColor = $fg
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)

$pnlTop = New-Object System.Windows.Forms.Panel
$pnlTop.Location = New-Object System.Drawing.Point(16, 16)
$pnlTop.Size = New-Object System.Drawing.Size(458, 58)
$pnlTop.BackColor = $bgPanel
$pnlTop.Add_Paint({
  param($s, $e)
  $p = New-Object System.Drawing.Pen($line, 1)
  $e.Graphics.DrawRectangle($p, 0, 0, $s.Width - 1, $s.Height - 1)
  $p.Dispose()
})
$form.Controls.Add($pnlTop)

$lblName = New-Object System.Windows.Forms.Label
$lblName.Text = [System.IO.Path]::GetFileName($FilePath)
$lblName.Location = New-Object System.Drawing.Point(14, 9)
$lblName.Size = New-Object System.Drawing.Size(340, 22)
$lblName.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 10)
$pnlTop.Controls.Add($lblName)

$lblMeta = New-Object System.Windows.Forms.Label
$lblMeta.Text = "$sizeMB  •  Connecting to Drive..."
$lblMeta.Location = New-Object System.Drawing.Point(14, 32)
$lblMeta.Size = New-Object System.Drawing.Size(340, 18)
$lblMeta.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$lblMeta.ForeColor = $muted
$pnlTop.Controls.Add($lblMeta)

$lblExp = New-Object System.Windows.Forms.Label
$lblExp.Text = if ($Expiry -eq "never") { "NEVER" } else { $Expiry.ToUpper() }
$lblExp.Location = New-Object System.Drawing.Point(368, 17)
$lblExp.Size = New-Object System.Drawing.Size(74, 24)
$lblExp.TextAlign = "MiddleCenter"
$lblExp.Font = New-Object System.Drawing.Font("Segoe UI Semibold", 8)
$lblExp.BackColor = [System.Drawing.Color]::FromArgb(45, 27, 18)
$lblExp.ForeColor = [System.Drawing.Color]::FromArgb(251, 146, 60)
$pnlTop.Controls.Add($lblExp)

$pnlBar = New-Object System.Windows.Forms.Panel
$pnlBar.Location = New-Object System.Drawing.Point(16, 88)
$pnlBar.Size = New-Object System.Drawing.Size(458, 30)
$pnlBar.BackColor = $bgField
$pnlBar.Add_Paint({
  param($s, $e)
  $g = $e.Graphics
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $pct = [Math]::Min(100, [Math]::Max(0, [double]$script:progressPct))
  $w = [int][Math]::Round(($s.Width - 2) * ($pct / 100.0))
  if ($w -gt 0) {
    $b = New-Object System.Drawing.SolidBrush($script:barColor)
    $g.FillRectangle($b, 1, 1, $w, $s.Height - 2)
    $b.Dispose()
  }
  $pen = New-Object System.Drawing.Pen($line, 1)
  $g.DrawRectangle($pen, 0, 0, $s.Width - 1, $s.Height - 1)
  $pen.Dispose()

  $txt = "{0:0.0}%" -f $pct
  $f = New-Object System.Drawing.Font("Segoe UI Semibold", 8.5)
  $sz = $g.MeasureString($txt, $f)
  $br = New-Object System.Drawing.SolidBrush($fg)
  $g.DrawString($txt, $f, $br, (($s.Width - $sz.Width) / 2), (($s.Height - $sz.Height) / 2))
  $br.Dispose(); $f.Dispose()
})
$form.Controls.Add($pnlBar)

$lblSpeed = New-Object System.Windows.Forms.Label
$lblSpeed.Text = "Speed: -- MB/s   |   ETA: --:--   |   Uploaded: 0 / $sizeMB"
$lblSpeed.Location = New-Object System.Drawing.Point(16, 126)
$lblSpeed.Size = New-Object System.Drawing.Size(458, 22)
$lblSpeed.Font = New-Object System.Drawing.Font("Consolas", 9)
$lblSpeed.ForeColor = $muted
$form.Controls.Add($lblSpeed)

$txtLink = New-Object System.Windows.Forms.TextBox
$txtLink.Location = New-Object System.Drawing.Point(16, 160)
$txtLink.Size = New-Object System.Drawing.Size(340, 34)
$txtLink.ReadOnly = $true
$txtLink.BackColor = $bgField
$txtLink.ForeColor = $muted
$txtLink.BorderStyle = "FixedSingle"
$txtLink.Text = "Generating share link..."
$form.Controls.Add($txtLink)

$btnCopy = New-Object System.Windows.Forms.Button
$btnCopy.Text = "Copy link"
$btnCopy.Location = New-Object System.Drawing.Point(364, 160)
$btnCopy.Size = New-Object System.Drawing.Size(110, 34)
$btnCopy.FlatStyle = "Flat"
$btnCopy.FlatAppearance.BorderSize = 1
$btnCopy.FlatAppearance.BorderColor = $line
$btnCopy.BackColor = $bgPanel
$btnCopy.ForeColor = $fg
$btnCopy.Enabled = $false
$btnCopy.Cursor = [System.Windows.Forms.Cursors]::Hand
$form.Controls.Add($btnCopy)

$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Text = "Cleanup runs automatically via Task Scheduler."
$lblStatus.Location = New-Object System.Drawing.Point(16, 206)
$lblStatus.Size = New-Object System.Drawing.Size(458, 22)
$lblStatus.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$lblStatus.ForeColor = $muted
$form.Controls.Add($lblStatus)

$resetTimer = New-Object System.Windows.Forms.Timer
$resetTimer.Interval = 2500
$resetTimer.Add_Tick({
  $resetTimer.Stop()
  if ($script:uploadDone -and -not $btnCopy.IsDisposed) {
    $btnCopy.Text = "Copy link"
    $btnCopy.BackColor = $bgPanel
    $btnCopy.ForeColor = $fg
  }
})

$btnCopy.Add_Click({
  if ([string]::IsNullOrWhiteSpace($script:currentLink)) { return }
  [System.Windows.Forms.Clipboard]::SetText($script:currentLink)
  $btnCopy.Text = "Link coppied"
  $btnCopy.BackColor = $okBg
  $btnCopy.ForeColor = $okFg
  $lblStatus.Text = "Link coppied to clipboard."
  $resetTimer.Stop()
  $resetTimer.Start()
})

$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = "node"
$psi.Arguments = "src\cli.js `"$FilePath`" --expiry $Expiry --json-progress"
$psi.WorkingDirectory = $projectDir
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true

$proc = New-Object System.Diagnostics.Process
$proc.StartInfo = $psi

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
  while (-not $proc.StandardOutput.EndOfStream) {
    $line = $proc.StandardOutput.ReadLine()
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    try {
      $m = $line | ConvertFrom-Json
      if ($m.type -eq "progress") {
        $script:progressPct = [double]$m.pct
        $upMB = "{0:N2} MB" -f ($m.uploaded / 1MB)
        $totMB = "{0:N2} MB" -f ($m.totalBytes / 1MB)
        $lblMeta.Text = "Uploading to Google Drive..."
        $lblSpeed.Text = "Speed: $($m.speedText)   |   ETA: $($m.etaText)   |   $upMB / $totMB"
        $pnlBar.Invalidate()
      } elseif ($m.type -eq "done") {
        $script:uploadDone = $true
        $script:progressPct = 100.0
        $script:currentLink = if ($m.directLink) { $m.directLink } else { $m.viewLink }
        $script:barColor = [System.Drawing.Color]::FromArgb(34, 197, 94)
        $pnlBar.Invalidate()
        $lblMeta.Text = "Uploaded  •  Expires: " + $(if ($m.expiresAt) { $m.expiresAt } else { "never" })
        $lblSpeed.Text = "Complete  |  $sizeMB uploaded"
        $txtLink.Text = $script:currentLink
        $txtLink.ForeColor = $fg
        $btnCopy.Enabled = $true
        if ($m.copied) {
          $btnCopy.Text = "Link coppied"
          $btnCopy.BackColor = $okBg
          $btnCopy.ForeColor = $okFg
          $lblStatus.Text = "Link coppied automatically."
          $resetTimer.Start()
        }
      }
    } catch {}
  }
  if ($proc.HasExited) {
    $timer.Stop()
    if ($proc.ExitCode -ne 0) {
      $err = $proc.StandardError.ReadToEnd().Trim()
      $script:barColor = [System.Drawing.Color]::FromArgb(220, 38, 38)
      $pnlBar.Invalidate()
      $lblMeta.Text = "Upload failed"
      $txtLink.Text = if ($err) { ($err -split "`r?`n" | Select-Object -First 1) } else { "Exit code $($proc.ExitCode)" }
    }
  }
})

$form.Add_Shown({ [void]$proc.Start(); $timer.Start() })
$form.Add_FormClosed({
  $timer.Stop(); $resetTimer.Stop()
  if (-not $proc.HasExited) { try { $proc.Kill() } catch {} }
})

[void]$form.ShowDialog()