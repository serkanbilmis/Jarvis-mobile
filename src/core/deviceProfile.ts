/**
 * Cihaz donanımını analiz edip en uygun Qwen 3.5 modelini ve çalışma
 * ayarlarını seçer. Saf (yan etkisiz) fonksiyonlardır; testlerle doğrulanır.
 */
import {
  LLM_MODELS,
  LlmModelSpec,
  LlmTier,
  WhisperSize,
  llmByTier,
} from './models';

export interface DeviceSnapshot {
  /** Sistemin bildirdiği toplam RAM (GB). 8 GB'lık telefon genelde ~7.3 bildirir. */
  totalRamGB: number;
  /** Şu an boş RAM (GB) */
  availRamGB: number;
  /** Mantıksal çekirdek sayısı */
  cores: number;
  /** En hızlı çekirdeğin azami frekansı (MHz), bilinmiyorsa 0 */
  maxFreqMHz: number;
  /** Uygulama verisi için boş depolama (GB) */
  freeStorageGB: number;
  /** Android'in "düşük RAM cihazı" bayrağı */
  isLowRamDevice: boolean;
  /** Desteklenen ABI listesi, ör. ['arm64-v8a', 'armeabi-v7a'] */
  abis: string[];
  /** SoC üreticisi / donanım adı (ör. "Qualcomm", "qcom", "mt6893", "Apple iPhone16,1") */
  socVendor: string;
  /** Yalnızca iOS: uygulama başına bellek sınırı (GB). iOS bu sınırı aşan uygulamayı kapatır. */
  appMemoryLimitGB?: number;
}

export interface ModelPlan {
  supported: boolean;
  reason: string;
  llm: LlmModelSpec;
  whisper: WhisperSize;
  /** llama.rn ayarları */
  nCtx: number;
  nThreads: number;
  nBatch: number;
  nGpuLayers: number;
  useMlock: boolean;
  /** Puan 0-100 (arayüzde gösterilir) */
  score: number;
  /** Seçim gerekçeleri (arayüzde listelenir) */
  notes: string[];
}

const TIER_ORDER: LlmTier[] = ['0.8B', '2B', '4B', '9B'];

/** Raporlanan RAM'e göre ham kademe (pazarlanan değerden ~%8-10 az raporlanır) */
export function tierFromRam(totalRamGB: number): LlmTier {
  if (totalRamGB >= 11) return '9B'; // 12 GB+
  if (totalRamGB >= 7) return '4B'; // 8 GB
  if (totalRamGB >= 5) return '2B'; // 6 GB
  return '0.8B'; // 3-4 GB
}

function stepDown(t: LlmTier): LlmTier {
  const i = TIER_ORDER.indexOf(t);
  return TIER_ORDER[Math.max(0, i - 1)];
}

export function isQualcomm(socVendor: string): boolean {
  return /qualcomm|qcom|qti|snapdragon|sm\d{4}|sdm\d{3}/i.test(socVendor);
}

export function isApple(socVendor: string): boolean {
  return /^apple/i.test(socVendor);
}

/** GPU hızlandırma: Apple → Metal, Qualcomm → OpenCL (Adreno) */
export function hasGpuBackend(socVendor: string): boolean {
  return isApple(socVendor) || isQualcomm(socVendor);
}

/** Mantıksal çekirdeğe göre iş parçacığı: big.LITTLE'da büyük çekirdek sayısı kadar */
export function threadsFor(cores: number): number {
  if (cores >= 8) return 4;
  if (cores >= 6) return 3;
  return Math.max(1, Math.min(2, cores));
}

export function planModel(d: DeviceSnapshot): ModelPlan {
  const notes: string[] = [];
  const arm64 = d.abis.some((a) => a === 'arm64-v8a' || a === 'x86_64' || a === 'arm64');

  let tier = tierFromRam(d.totalRamGB);
  notes.push(`RAM ${d.totalRamGB.toFixed(1)} GB → başlangıç kademesi ${tier}`);

  if (d.isLowRamDevice && tier !== '0.8B') {
    tier = '0.8B';
    notes.push('Android "düşük RAM" bayrağı → 0.8B');
  }

  // Zayıf işlemci: bir kademe küçült (yanıt süresi için)
  const weakCpu = d.cores < 6 || (d.maxFreqMHz > 0 && d.maxFreqMHz < 2000);
  if (weakCpu && tier !== '0.8B') {
    tier = stepDown(tier);
    notes.push(`İşlemci sınırlı (${d.cores} çekirdek, ${d.maxFreqMHz || '?'} MHz) → ${tier}`);
  }

  // iOS: uygulama bellek sınırı (jetsam) aşılmamalı; model + KV önbelleği sınırın %85'ini geçmesin
  if (d.appMemoryLimitGB && d.appMemoryLimitGB > 0) {
    while (tier !== '0.8B' && llmByTier(tier).runtimeRamGB > d.appMemoryLimitGB * 0.85) {
      tier = stepDown(tier);
      notes.push(`iOS uygulama bellek sınırı ${d.appMemoryLimitGB.toFixed(1)} GB → ${tier}`);
    }
  }

  // Depolama: model + %10 + 0.5 GB pay sığmalı
  while (tier !== '0.8B' && llmByTier(tier).sizeGB * 1.1 + 0.5 > d.freeStorageGB) {
    tier = stepDown(tier);
    notes.push(`Boş alan ${d.freeStorageGB.toFixed(1)} GB → ${tier}`);
  }

  const llm = llmByTier(tier);
  const storageOk = llm.sizeGB * 1.1 + 0.3 <= d.freeStorageGB;

  // Bağlam penceresi: RAM payına göre
  const budget = d.appMemoryLimitGB ? Math.min(d.totalRamGB, d.appMemoryLimitGB) : d.totalRamGB;
  const headroom = budget - llm.runtimeRamGB;
  const nCtx = headroom >= 3 ? 4096 : headroom >= 1.5 ? 3072 : 2048;

  const gpu = hasGpuBackend(d.socVendor);
  if (isApple(d.socVendor)) notes.push('Apple GPU: Metal hızlandırma kullanılacak');
  else if (gpu) notes.push('Qualcomm Adreno: OpenCL GPU hızlandırma denenecek');

  const whisper: WhisperSize =
    d.totalRamGB >= 7 && !weakCpu ? 'small' : d.totalRamGB >= 3.5 ? 'base' : 'tiny';

  let supported = arm64 && storageOk;
  let reason = 'Uygun';
  if (!arm64) reason = 'llama.rn yalnızca 64-bit (arm64) cihazları destekler';
  else if (!storageOk) reason = `En küçük model için bile yer yok (gereken ~${(llm.sizeGB * 1.1 + 0.3).toFixed(1)} GB)`;

  const score = Math.round(
    Math.min(100,
      (Math.min(d.totalRamGB, 16) / 16) * 50 +
      (Math.min(d.cores, 8) / 8) * 20 +
      (Math.min(d.maxFreqMHz || 2000, 3300) / 3300) * 20 +
      (gpu ? 10 : 5)),
  );

  return {
    supported,
    reason,
    llm,
    whisper,
    nCtx,
    nThreads: threadsFor(d.cores),
    nBatch: tier === '9B' ? 256 : 512,
    nGpuLayers: gpu ? 99 : 0,
    // mlock yalnızca bol RAM varsa ve iOS değilse (iOS'ta bellek sınırını zorlar)
    useMlock: headroom >= 4 && !isApple(d.socVendor),
    score,
    notes,
  };
}

/** Kullanıcının elle seçtiği kademe için aynı ayarları üretir */
export function planForTier(d: DeviceSnapshot, tier: LlmTier): ModelPlan {
  const base = planModel(d);
  const llm = llmByTier(tier);
  const budget = d.appMemoryLimitGB ? Math.min(d.totalRamGB, d.appMemoryLimitGB) : d.totalRamGB;
  const headroom = budget - llm.runtimeRamGB;
  const notes = [...base.notes, `Kullanıcı seçimi: ${tier}`];
  if (headroom < 0.8) notes.push('Uyarı: Bu model cihaz RAM\'i için büyük, uygulama kapanabilir');
  return {
    ...base,
    llm,
    nCtx: headroom >= 3 ? 4096 : headroom >= 1.5 ? 3072 : 2048,
    useMlock: headroom >= 4 && !isApple(d.socVendor),
    nBatch: tier === '9B' ? 256 : 512,
    notes,
  };
}

export const ALL_TIERS = LLM_MODELS.map((m) => m.tier);
