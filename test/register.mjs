// Node'un yerleşik TypeScript tip ayıklama desteğiyle testleri çalıştırmak için
// uzantısız göreli importları (./x) → ./x.ts olarak çözer.
import { register } from 'node:module';
register('./resolve-ts.mjs', import.meta.url);
