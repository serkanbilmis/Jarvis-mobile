import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeDevice, isOpenClCapable, nominalRamGb, recommendThreads, type DeviceProfile } from '../src/core/deviceAnalyzer';
import { llmVariant, parseLlmId } from '../src/core/modelCatalog';

const GB = 1024 ** 3;

function device(over: Partial<DeviceProfile>): DeviceProfile {
  return {
    totalRamBytes: 7.4 * GB,
    availRamBytes: 3.2 * GB,
    cpuCores: 8,
    maxCpuFreqMhz: 2800,
    abis: ['arm64-v8a', 'armeabi-v7a'],
    socManufacturer: 'Mediatek',
    socModel: 'MT6877',
    freeStorageBytes: 40 * GB,
    androidApi: 34,
    ...over,
  };
}

test('nominal RAM pazarlama değerine yuvarlanır', () => {
  assert.equal(nominalRamGb(7.4 * GB), 8);
  assert.equal(nominalRamGb(11.2 * GB), 12);
  assert.equal(nominalRamGb(5.5 * GB), 6);
  assert.equal(nominalRamGb(3.6 * GB), 4);
  assert.equal(nominalRamGb(2.7 * GB), 3);
  assert.equal(nominalRamGb(15.1 * GB), 16);
});

test('RAM sınıfına göre model boyutu seçilir', () => {
  assert.equal(analyzeDevice(device({ totalRamBytes: 2.7 * GB, availRamBytes: 1 * GB })).llm.size, '0.8B');
  assert.equal(analyzeDevice(device({ totalRamBytes: 5.5 * GB, availRamBytes: 2.5 * GB })).llm.size, '2B');
  assert.equal(analyzeDevice(device({ totalRamBytes: 7.4 * GB })).llm.size, '4B');
  // 12 GB ama amiral gemisi değil → 4B
  assert.equal(analyzeDevice(device({ totalRamBytes: 11.2 * GB, availRamBytes: 6 * GB })).llm.size, '4B');
  // 12 GB + 3.3 GHz 8 çekirdek → 9B
  assert.equal(
    analyzeDevice(device({ totalRamBytes: 11.2 * GB, availRamBytes: 6 * GB, maxCpuFreqMhz: 3300 })).llm.size,
    '9B',
  );
  assert.equal(analyzeDevice(device({ totalRamBytes: 15.2 * GB, availRamBytes: 8 * GB })).llm.size, '9B');
});

test('depolama yetersizse daha küçük modele düşer', () => {
  const r = analyzeDevice(device({ totalRamBytes: 7.4 * GB, freeStorageBytes: 2.5 * GB }));
  assert.equal(r.llm.size, '2B');
  assert.ok(r.warnings.some((w) => w.includes('depolama')));
});

test('boş RAM çok azsa model küçülür ve bağlam kısalır', () => {
  const r = analyzeDevice(device({ totalRamBytes: 1.5 * GB, availRamBytes: 0.2 * GB }));
  assert.equal(r.llm.size, '0.8B');
  assert.equal(r.ctx, 1024);
});

test('32 bit cihaz desteklenmez', () => {
  const r = analyzeDevice(device({ abis: ['armeabi-v7a'] }));
  assert.equal(r.supported, false);
});

test('Snapdragon 8 Gen 2 → OpenCL + Q4_0', () => {
  assert.equal(isOpenClCapable('QTI', 'SM8550'), true);
  assert.equal(isOpenClCapable('QTI', 'SM8750'), true);
  assert.equal(isOpenClCapable('QTI', 'SM6375'), false);
  assert.equal(isOpenClCapable('Mediatek', 'MT6989'), false);
  const r = analyzeDevice(device({ socManufacturer: 'QTI', socModel: 'SM8550', maxCpuFreqMhz: 3200 }));
  assert.equal(r.useGpu, true);
  assert.equal(r.gpuLayers, 99);
  assert.equal(r.llm.quant, 'Q4_0');
  assert.match(r.llm.fileName, /Qwen3\.5-4B-Q4_0\.gguf/);
});

test('iş parçacığı sayısı performans çekirdeklerine göre', () => {
  assert.equal(recommendThreads(8, '2B'), 4);
  assert.equal(recommendThreads(4, '0.8B'), 3);
  assert.equal(recommendThreads(6, '2B'), 4);
  assert.equal(recommendThreads(8, '9B'), 6);
});

test('whisper modeli RAM sınıfına göre', () => {
  assert.equal(analyzeDevice(device({ totalRamBytes: 2.7 * GB, availRamBytes: 1 * GB })).whisper.id, 'whisper-tiny-q5_1');
  assert.equal(analyzeDevice(device({ totalRamBytes: 5.5 * GB })).whisper.id, 'whisper-base-q5_1');
  assert.equal(analyzeDevice(device({ totalRamBytes: 7.4 * GB })).whisper.id, 'whisper-small-q5_1');
});

test('model URL ve kimlik çözümleme', () => {
  const v = llmVariant('2B');
  assert.equal(v.url, 'https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf?download=true');
  assert.deepEqual(parseLlmId(v.id), { size: '2B', quant: 'Q4_K_M' });
  assert.deepEqual(parseLlmId('qwen3.5-0.8b-q4_0'), { size: '0.8B', quant: 'Q4_0' });
  assert.equal(parseLlmId('foo'), null);
});
