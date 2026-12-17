
Add-Type -AssemblyName System.Drawing

function New-RsDevPngBytes([int]$size, [string]$savePngPath) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $pad = [float]($size * 0.06)
  $w = [float]($size - $pad * 2)
  $r = [float]($size * 0.22)

  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($pad, $pad, $d, $d, 180, 90)
  $path.AddArc($pad + $w - $d, $pad, $d, $d, 270, 90)
  $path.AddArc($pad + $w - $d, $pad + $w - $d, $d, $d, 0, 90)
  $path.AddArc($pad, $pad + $w - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 11, 18, 32))
  $g.FillPath($bgBrush, $path)

  $borderRect = New-Object System.Drawing.RectangleF($pad, $pad, $w, $w)
  $gradBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $borderRect,
    [System.Drawing.Color]::FromArgb(255, 16, 185, 129),
    [System.Drawing.Color]::FromArgb(255, 56, 189, 248),
    45
  )
  $penWidth = [Math]::Max(1.5, $size * 0.055)
  $borderPen = New-Object System.Drawing.Pen($gradBrush, $penWidth)
  $g.DrawPath($borderPen, $path)

  $dotSize = [float]($size * 0.085)
  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
  $g.FillEllipse($dotBrush, [float]($size * 0.72), [float]($size * 0.21), $dotSize, $dotSize)

  $chevPenW = [Math]::Max(1.5, $size * 0.065)
  $leftPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 16, 185, 129), $chevPenW)
  $leftPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $leftPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $leftPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($leftPen, [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($size * 0.30), ($size * 0.39))),
    (New-Object System.Drawing.PointF(($size * 0.20), ($size * 0.48))),
    (New-Object System.Drawing.PointF(($size * 0.30), ($size * 0.57)))
  ))

  $rightPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 56, 189, 248), $chevPenW)
  $rightPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rightPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rightPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($rightPen, [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($size * 0.70), ($size * 0.39))),
    (New-Object System.Drawing.PointF(($size * 0.80), ($size * 0.48))),
    (New-Object System.Drawing.PointF(($size * 0.70), ($size * 0.57)))
  ))

  $font = New-Object System.Drawing.Font("Segoe UI", [float]($size * 0.25), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $textRect = New-Object System.Drawing.RectangleF(0, ($size * 0.33), $size, ($size * 0.31))
  $g.DrawString("RS", $font, [System.Drawing.Brushes]::White, $textRect, $sf)

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 20, 184, 166), [Math]::Max(1.2, $size * 0.04))
  $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($linePen, ($size * 0.40), ($size * 0.67), ($size * 0.60), ($size * 0.67))

  if ($savePngPath) {
    $bmp.Save($savePngPath, [System.Drawing.Imaging.ImageFormat]::Png)
  }

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()

  $ms.Dispose(); $linePen.Dispose(); $sf.Dispose(); $font.Dispose()
  $rightPen.Dispose(); $leftPen.Dispose(); $dotBrush.Dispose()
  $borderPen.Dispose(); $gradBrush.Dispose(); $bgBrush.Dispose(); $path.Dispose()
  $g.Dispose(); $bmp.Dispose()
  return ,$bytes
}

$outIco = $args[0]
$outPng = $args[1]
$sizes = @(256, 64, 48, 32, 16)
$images = @()
foreach ($s in $sizes) {
  $pngTarget = if ($s -eq 64) { $outPng } else { $null }
  $images += ,@($s, (New-RsDevPngBytes $s $pngTarget))
}

$fs = New-Object System.IO.FileStream($outIco, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$images.Count)

$offset = 6 + (16 * $images.Count)
foreach ($img in $images) {
  $sz = [int]$img[0]
  $data = [byte[]]$img[1]
  $dim = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
  $bw.Write($dim); $bw.Write($dim); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32)
  $bw.Write([UInt32]$data.Length); $bw.Write([UInt32]$offset)
  $offset += $data.Length
}
foreach ($img in $images) {
  $bw.Write([byte[]]$img[1])
}
$bw.Flush(); $bw.Dispose(); $fs.Dispose()
