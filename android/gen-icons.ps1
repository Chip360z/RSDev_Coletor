
Add-Type -AssemblyName System.Drawing
function Save-RsDevIcon([int]$size, [string]$outPath, [bool]$roundMask) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::FromArgb(255, 11, 18, 32))

  $pad = [float]($size * 0.12)
  $w = [float]($size - $pad * 2)
  $r = [float]($size * 0.20)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($pad, $pad, $d, $d, 180, 90)
  $path.AddArc($pad + $w - $d, $pad, $d, $d, 270, 90)
  $path.AddArc($pad + $w - $d, $pad + $w - $d, $d, $d, 0, 90)
  $path.AddArc($pad, $pad + $w - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  $borderRect = New-Object System.Drawing.RectangleF($pad, $pad, $w, $w)
  $gradBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($borderRect, [System.Drawing.Color]::FromArgb(255, 16, 185, 129), [System.Drawing.Color]::FromArgb(255, 56, 189, 248), 45)
  $borderPen = New-Object System.Drawing.Pen($gradBrush, [Math]::Max(1.5, $size * 0.05))
  $g.DrawPath($borderPen, $path)

  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
  $dotSz = [float]($size * 0.08)
  $g.FillEllipse($dotBrush, [float]($size * 0.70), [float]($size * 0.24), $dotSz, $dotSz)

  $chevW = [Math]::Max(1.5, $size * 0.055)
  $leftPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 16, 185, 129), $chevW)
  $leftPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $leftPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round; $leftPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($leftPen, [System.Drawing.PointF[]]@((New-Object System.Drawing.PointF(($size * 0.32), ($size * 0.40))), (New-Object System.Drawing.PointF(($size * 0.22), ($size * 0.48))), (New-Object System.Drawing.PointF(($size * 0.32), ($size * 0.56)))))

  $rightPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 56, 189, 248), $chevW)
  $rightPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $rightPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round; $rightPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($rightPen, [System.Drawing.PointF[]]@((New-Object System.Drawing.PointF(($size * 0.68), ($size * 0.40))), (New-Object System.Drawing.PointF(($size * 0.78), ($size * 0.48))), (New-Object System.Drawing.PointF(($size * 0.68), ($size * 0.56)))))

  $font = New-Object System.Drawing.Font("Segoe UI", [float]($size * 0.22), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat; $sf.Alignment = [System.Drawing.StringAlignment]::Center; $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString("RS", $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF(0, ($size * 0.34), $size, ($size * 0.29))), $sf)

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 20, 184, 166), [Math]::Max(1.2, $size * 0.035))
  $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($linePen, ($size * 0.41), ($size * 0.65), ($size * 0.59), ($size * 0.65))

  $dir = Split-Path -Parent $outPath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $linePen.Dispose(); $sf.Dispose(); $font.Dispose(); $rightPen.Dispose(); $leftPen.Dispose(); $dotBrush.Dispose(); $borderPen.Dispose(); $gradBrush.Dispose(); $path.Dispose(); $g.Dispose(); $bmp.Dispose()
}

$resDir = $args[0]
$densities = @{
  'mipmap-mdpi' = @(48, 108)
  'mipmap-hdpi' = @(72, 162)
  'mipmap-xhdpi' = @(96, 216)
  'mipmap-xxhdpi' = @(144, 324)
  'mipmap-xxxhdpi' = @(192, 432)
}
foreach ($k in $densities.Keys) {
  $szLauncher = $densities[$k][0]
  $szFg = $densities[$k][1]
  Save-RsDevIcon $szLauncher (Join-Path $resDir "$k\ic_launcher.png") $false
  Save-RsDevIcon $szLauncher (Join-Path $resDir "$k\ic_launcher_round.png") $true
  Save-RsDevIcon $szFg (Join-Path $resDir "$k\ic_launcher_foreground.png") $false
}
