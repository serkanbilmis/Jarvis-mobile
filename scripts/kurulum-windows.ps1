# JARVIS Mobile — Windows kurulum betiği
# Kullanım (PowerShell, proje klasöründe):
#   powershell -ExecutionPolicy Bypass -File scripts\kurulum-windows.ps1
# Parametreler:
#   -Bulut      : APK'yı bilgisayarda değil Expo EAS bulutunda derle (Android SDK gerekmez)
#   -Kur        : Derleme sonrası USB ile bağlı telefona adb ile kur
param([switch]$Bulut, [switch]$Kur)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

function Adim($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Hata($m) { Write-Host "HATA: $m" -ForegroundColor Red; exit 1 }

Adim 'Ön koşullar denetleniyor'
$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node) { Hata 'Node.js bulunamadı. https://nodejs.org adresinden LTS (20 veya üstü) kurun.' }
$nv = [int]((node -v).TrimStart('v').Split('.')[0])
if ($nv -lt 20) { Hata "Node.js 20+ gerekli (bulunan: $(node -v))." }
Write-Host "  Node $(node -v) ✓"

if (-not $Bulut) {
  if (-not $env:ANDROID_HOME) {
    $guess = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
    if (Test-Path $guess) { $env:ANDROID_HOME = $guess; Write-Host "  ANDROID_HOME = $guess" }
    else { Hata 'Android SDK bulunamadı. Android Studio kurun veya -Bulut ile bulutta derleyin.' }
  }
  if (-not $env:JAVA_HOME) {
    $jbr = 'C:\Program Files\Android\Android Studio\jbr'
    if (Test-Path $jbr) { $env:JAVA_HOME = $jbr; Write-Host "  JAVA_HOME = $jbr" }
    else { Hata 'JDK 17 bulunamadı (JAVA_HOME). Android Studio içindeki jbr klasörünü kullanabilirsiniz.' }
  }
  $env:Path = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
}

Adim 'Bağımlılıklar kuruluyor (birkaç dakika sürebilir)'
npm install
if ($LASTEXITCODE -ne 0) { Hata 'npm install başarısız.' }
npx expo install --fix
if ($LASTEXITCODE -ne 0) { Write-Host '  expo install --fix uyarı verdi, devam ediliyor' -ForegroundColor Yellow }

Adim 'Birim testleri'
npm test
if ($LASTEXITCODE -ne 0) { Hata 'Testler başarısız.' }

Adim 'Türkçe Piper sesi indiriliyor (~70 MB, APK içine gömülecek)'
node scripts/fetch-voice.mjs
if ($LASTEXITCODE -ne 0) { Write-Host '  Piper indirilemedi; uygulama sistem sesine düşecek.' -ForegroundColor Yellow }

if ($Bulut) {
  Adim 'EAS bulut derlemesi (ücretsiz Expo hesabı ister)'
  npx eas-cli@latest build -p android --profile preview
  Write-Host "`nDerleme bitince verilen bağlantıdan APK'yı telefona indirip kurun." -ForegroundColor Green
  exit 0
}

Adim 'APK derleniyor (ilk derleme 10-20 dakika sürebilir)'
node scripts/build-apk.mjs
if ($LASTEXITCODE -ne 0) { Hata 'Derleme başarısız.' }

if ($Kur) {
  Adim 'Telefona kuruluyor (USB hata ayıklama açık olmalı)'
  adb devices
  adb install -r dist\JARVIS.apk
}

Write-Host "`n✓ Tamamlandı. APK: dist\JARVIS.apk" -ForegroundColor Green
Write-Host '  İlk açılışta KURULUM sekmesinden modeli indirin veya içe aktarın; sonrasında internet gerekmez.'
