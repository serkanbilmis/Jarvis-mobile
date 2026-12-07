# JARVIS Mobile — iPhone kurulumu (Windows'tan, Mac gerekmeden, Expo EAS bulutuyla)
# Kullanım:  powershell -ExecutionPolicy Bypass -File scripts\kurulum-ios.ps1
#   -TestFlight : Ad Hoc yerine TestFlight'a yükle (App Store Connect'te uygulama kaydı gerekir)
# Gerekenler: Node.js 20+, ücretsiz Expo hesabı, ÜCRETLİ Apple Developer Program üyeliği (yıllık).
param([switch]$TestFlight)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
function Adim($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }

Adim 'Bağımlılıklar'
npm install
npx expo install --fix

Adim 'Birim testleri'
npm test
if ($LASTEXITCODE -ne 0) { Write-Host 'Testler başarısız.' -ForegroundColor Red; exit 1 }

Adim 'Türkçe Piper sesi (uygulama paketine gömülecek)'
node scripts/fetch-voice.mjs

Adim 'Expo hesabına giriş'
npx eas-cli@latest login

if ($TestFlight) {
  Adim 'Bulutta derle ve TestFlight''a gönder'
  npx eas-cli@latest build -p ios --profile production --auto-submit
  Write-Host "`nİşlem bitince iPhone'daki TestFlight uygulamasından JARVIS'i kurun." -ForegroundColor Green
  exit 0
}

Adim 'iPhone''unuzu kaydedin (Ad Hoc dağıtım için bir kez)'
Write-Host 'Açılan bağlantıyı/QR kodunu iPhone''da Safari ile açıp profili yükleyin.' -ForegroundColor Yellow
npx eas-cli@latest device:create

Adim 'Bulutta iOS derlemesi (15-30 dk)'
npx eas-cli@latest build -p ios --profile preview

Write-Host @"

✓ Derleme bitince verilen bağlantıyı iPhone'da Safari ile açıp "Yükle"ye dokunun.
  İlk açılışta: Ayarlar > Gizlilik ve Güvenlik > Geliştirici Modu'nu açmanız istenebilir.
  JARVIS'i açınca KURULUM sekmesinden modeli indirin; sonrasında internet gerekmez.
"@ -ForegroundColor Green
