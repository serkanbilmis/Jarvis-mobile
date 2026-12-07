#!/usr/bin/env bash
# Piper Türkçe sesini (sherpa-onnx paketi) indirir ve APK'ya gömülmek üzere assets-native/models altına açar.
set -euo pipefail
cd "$(dirname "$0")/.."
VOICE="vits-piper-tr_TR-fahrettin-medium"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${VOICE}.tar.bz2"
DEST="assets-native/models"
if [ -f "${DEST}/${VOICE}/tokens.txt" ]; then
  echo "Piper sesi zaten mevcut: ${DEST}/${VOICE}"; exit 0
fi
mkdir -p "${DEST}"
TMP="$(mktemp -d)"
echo "İndiriliyor: ${URL}"
curl -fL --retry 3 -o "${TMP}/voice.tar.bz2" "${URL}"
tar -xjf "${TMP}/voice.tar.bz2" -C "${DEST}"
rm -rf "${TMP}"
# APK boyutunu küçültmek için Türkçe dışındaki espeak sözlüklerini kaldır
if [ -d "${DEST}/${VOICE}/espeak-ng-data" ]; then
  find "${DEST}/${VOICE}/espeak-ng-data" -maxdepth 1 -name '*_dict' ! -name 'tr_dict' -delete || true
fi
echo "Tamam: ${DEST}/${VOICE}"
ls -la "${DEST}/${VOICE}"
