param([string]$Dir = $PSScriptRoot, [string]$Voice = "Microsoft Zira Desktop", [int]$Rate = 0)
# One wav per line of script.json (22.05 kHz mono), named <scene>_<n>.wav, so the film can place each line.
Add-Type -AssemblyName System.Speech
$script = Get-Content -Raw -Encoding UTF8 (Join-Path $Dir "script.json") | ConvertFrom-Json
$out = Join-Path $Dir "lines"
New-Item -ItemType Directory -Force $out | Out-Null
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
foreach ($sc in $script) {
  $i = 0
  foreach ($line in $sc.lines) {
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $s.SelectVoice($Voice)
    $s.Rate = $Rate
    $s.SetOutputToWaveFile((Join-Path $out ("{0}_{1}.wav" -f $sc.scene, $i)), $fmt)
    $s.Speak($line)
    $s.Dispose()
    $i++
  }
}
Get-ChildItem $out | Measure-Object | Select-Object -ExpandProperty Count
