/**
 * Telefonun RAM, işlemci ve depolama bilgilerine göre en uygun Qwen 3.5 modelini,
 * Whisper modelini ve çalışma parametrelerini (iş parçacığı, GPU, bağlam) seçer.
 * Saf fonksiyonlardır: native modülden gelen profil ile test edilebilir.
 */
import {
  LLM_SIZES,
  WHISPER_CATALOG,
  llmVariant,
  type LlmSize,
  type LlmVariant,
  type Quant,
  type WhisperVariant,
} from './modelCatalog';

export interface DeviceProfile {
  totalRamBytes: number;
  availRamBytes: number;
  cpuCores: number;
  /** En yüksek çekirdek frekansı (MHz), okunamazsa 0. */
  maxCpuFreqMhz: number;
  abis: string[];
  socManufacturer?: string;
  socModel?: string;
  /** Uygulama veri dizininde boş alan. */
  freeStorageBytes: number;
  androidApi: number;
  deviceName?: string;
}

export type Tier = 'giris' | 'orta' | 'ust' | 'amiral';

export interface Recommendation {
  supported: boolean;
  tier: Tier;
  nominalRamGb: number;
  llm: LlmVariant;
  whisper: WhisperVariant;
  threads: number;
  useGpu: boolean;
  gpuLayers: number;
  ctx: number;
  /** Kullanıcıya gösterilecek gerekçeler. */
  reasons: string[];
  warnings: string[];
}

const GB = 1024 ** 3;
const MARKETED_RAM_GB = [1, 2, 3, 4, 6, 8, 10, 12, 16, 18, 24, 32];

/**
 * Android'in bildirdiği toplam RAM, çekirdeğe ayrılan bölüm yüzünden kutudaki değerden küçüktür
 * (ör. 8 GB → ~7.4 GB). Kutudaki (pazarlama) değeri tahmin eder.
 */
export function nominalRamGb(totalRamBytes: number): number {
  const gb = totalRamBytes / GB;
  let best = MARKETED_RAM_GB[0];
  for (const m of MARKETED_RAM_GB) {
    if (gb >= m * 0.86) best = m;
  }
  return best;
}

/** llama.cpp Adreno OpenCL arka ucu Adreno 7xx/8xx GPU'larda (Snapdragon 8 Gen 1 ve sonrası) test edilmiştir. */
export function isOpenClCapable(socManufacturer?: string, socModel?: string): boolean {
  if (!socModel) return false;
  const manu = (socManufacturer ?? '').toUpperCase();
  if (manu && manu !== 'QTI' && manu !== 'QUALCOMM') return false;
  const m = socModel.toUpperCase().replace(/\s+/g, '');
  // SM8450 (8 Gen1), SM8475 (8+ Gen1), SM8550 (8 Gen2), SM8650 (8 Gen3), SM8750 (8 Elite), SM8635 (8s Gen3),
  // SM7475 (7+ Gen2), SM7550 (7 Gen3), SM7675 (7+ Gen3), SM8735/SM8850 ve sonrası
  return /^SM(8[4-9]\d\d|7475|7550|7675)/.test(m);
}

export function recommendThreads(cores: number, size: LlmSize): number {
  if (cores <= 2) return 1;
  if (cores <= 4) return cores - 1;
  // Büyük.ORTA.küçük çekirdek yapısında verimli çekirdeklere yüklenmek yavaşlatır.
  const perf = cores >= 8 ? 4 : cores - 2;
  return size === '9B' && cores >= 8 ? Math.min(6, cores - 2) : perf;
}

function baseSizeForRam(nominal: number, isFlagship: boolean): LlmSize {
  if (nominal <= 3) return '0.8B';
  if (nominal <= 6) return '2B';
  if (nominal < 12) return '4B';
  if (nominal < 16) return isFlagship ? '9B' : '4B';
  return '9B';
}

function tierFor(size: LlmSize): Tier {
  return ({ '0.8B': 'giris', '2B': 'orta', '4B': 'ust', '9B': 'amiral' } as const)[size];
}

function pickWhisper(nominal: number): WhisperVariant {
  const [tiny, base, small] = WHISPER_CATALOG;
  if (nominal <= 3) return tiny;
  if (nominal >= 8) return small;
  return base;
}

function fmtGb(bytes: number): string {
  return `${(bytes / GB).toFixed(1)} GB`;
}

export function analyzeDevice(p: DeviceProfile): Recommendation {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const nominal = nominalRamGb(p.totalRamBytes);
  const supportedAbi = p.abis.some((a) => a === 'arm64-v8a' || a === 'x86_64');
  const flagship = p.cpuCores >= 8 && p.maxCpuFreqMhz >= 3000;
  const gpuCapable = isOpenClCapable(p.socManufacturer, p.socModel);
  const quant: Quant = gpuCapable ? 'Q4_0' : 'Q4_K_M';

  reasons.push(`RAM: ${fmtGb(p.totalRamBytes)} (≈${nominal} GB sınıfı), boş: ${fmtGb(p.availRamBytes)}`);
  reasons.push(
    `İşlemci: ${p.cpuCores} çekirdek${p.maxCpuFreqMhz ? `, en yüksek ${(p.maxCpuFreqMhz / 1000).toFixed(2)} GHz` : ''}` +
      (p.socModel ? ` (${p.socModel})` : ''),
  );
  reasons.push(`Depolama: ${fmtGb(p.freeStorageBytes)} boş`);

  if (!supportedAbi) {
    warnings.push('Bu cihaz 64 bit ARM (arm64-v8a) desteklemiyor; yerel model çalıştırılamaz.');
  }

  let idx = LLM_SIZES.indexOf(baseSizeForRam(nominal, flagship));
  const whisper = pickWhisper(nominal);

  // RAM bütçesi: Android arka plan uygulamalarını kapatarak boş RAM'i artırabilir,
  // ancak toplam RAM'in ~%60'ından fazlasını almak sistem tarafından öldürülme riski taşır.
  const ramBudget = Math.min(Math.max(p.availRamBytes * 1.3, p.totalRamBytes * 0.45), p.totalRamBytes * 0.6);
  const storageNeed = (v: LlmVariant) => v.approxBytes + whisper.approxBytes + 0.8 * GB;

  let llm = llmVariant(LLM_SIZES[idx], quant);
  while (idx > 0 && (llm.ramBytes > ramBudget || storageNeed(llm) > p.freeStorageBytes)) {
    const why = llm.ramBytes > ramBudget ? 'RAM' : 'depolama';
    idx -= 1;
    const smaller = llmVariant(LLM_SIZES[idx], quant);
    warnings.push(`${llm.size} modeli için ${why} yetersiz; ${smaller.size} seçildi.`);
    llm = smaller;
  }

  // En küçük modelde bile RAM sıkışıksa bağlamı kısalt.
  let ctx = llm.ctx;
  if (llm.ramBytes > ramBudget) {
    ctx = 1024;
    llm = llmVariant(llm.size, quant, ctx);
    warnings.push('Boş RAM çok düşük; bağlam penceresi 1024 token ile sınırlandı.');
  }
  if (storageNeed(llm) > p.freeStorageBytes) {
    warnings.push(`Depolama yetersiz: en az ${fmtGb(storageNeed(llm))} boş alan gerekli.`);
  }

  const threads = recommendThreads(p.cpuCores, llm.size);
  reasons.push(`Seçilen model: ${llm.label} · ~${fmtGb(llm.approxBytes)} · ${threads} iş parçacığı`);
  if (gpuCapable) reasons.push('Adreno GPU algılandı: OpenCL hızlandırma ve Q4_0 format kullanılacak.');
  reasons.push(`Ses tanıma: ${whisper.label}`);

  return {
    supported: supportedAbi,
    tier: tierFor(llm.size),
    nominalRamGb: nominal,
    llm,
    whisper,
    threads,
    useGpu: gpuCapable,
    gpuLayers: gpuCapable ? 99 : 0,
    ctx,
    reasons,
    warnings,
  };
}
