/** Başlangıç hatası ekranı: uygulama kapanmak yerine hatayı gösterir. */
import React from 'react';
import { ScrollView, Text, View } from 'react-native';

export default function CrashScreen({ error }: { error: unknown }) {
  const e = error as { message?: string; stack?: string } | undefined;
  return (
    <View style={{ flex: 1, backgroundColor: '#02060C', paddingTop: 60, paddingHorizontal: 18 }}>
      <Text style={{ color: '#FF3D5A', fontFamily: 'monospace', fontSize: 18, fontWeight: '700', letterSpacing: 2 }}>
        ⚠ SİSTEM HATASI
      </Text>
      <Text style={{ color: '#D8F6FF', marginTop: 10, marginBottom: 14, fontSize: 14 }}>
        JARVIS başlatılırken bir hata oluştu. Bu ekranın görüntüsünü alıp geliştiriciye gönderin.
      </Text>
      <ScrollView style={{ flex: 1 }}>
        <Text selectable style={{ color: '#FFB300', fontFamily: 'monospace', fontSize: 13 }}>
          {e?.message ?? String(error)}
        </Text>
        <Text selectable style={{ color: '#6E9AAB', fontFamily: 'monospace', fontSize: 11, marginTop: 12 }}>
          {(e?.stack ?? '').split('\n').slice(0, 25).join('\n')}
        </Text>
      </ScrollView>
    </View>
  );
}
