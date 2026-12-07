#!/usr/bin/env bash
# Bağımlılıkları Expo SDK 58 ile uyumlu sürümlere sabitleyerek kurar.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -f package-lock.json ]; then
  npm ci --legacy-peer-deps
  exit 0
fi
npm install --legacy-peer-deps --no-audit --no-fund expo@~58.0.0
# Expo SDK'ya bağlı paketler: expo install doğru sürümleri seçer
npx expo install react react-native react-native-svg react-native-safe-area-context \
  expo-audio expo-build-properties expo-file-system expo-haptics expo-keep-awake \
  expo-notifications expo-speech expo-sqlite expo-status-bar -- --legacy-peer-deps
# Yerel yapay zekâ kütüphaneleri (New Architecture)
npm install --legacy-peer-deps --no-audit --no-fund \
  llama.rn@latest whisper.rn@latest react-native-sherpa-onnx@latest \
  @fugood/react-native-audio-pcm-stream@latest @dr.pogodin/react-native-fs@latest
npm install --legacy-peer-deps --no-audit --no-fund -D typescript @types/react
npx expo install --fix -- --legacy-peer-deps || true
echo "Bağımlılıklar hazır. package-lock.json dosyasını depoya eklemeniz önerilir."
