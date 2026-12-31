import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { getSettings, initDatabase } from '@/db/database';
import type { AppSettings } from '@/types';

type DatabaseContextValue = {
  ready: boolean;
  settings: AppSettings;
  refreshSettings: () => Promise<void>;
  bumpVersion: () => void;
  dataVersion: number;
};

const DatabaseContext = createContext<DatabaseContextValue | null>(null);

export function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>({
    tripBaseCurrency: 'KRW',
    dailyBaseCurrency: 'KRW',
    cardFeePercent: 2.5,
  });
  const [dataVersion, setDataVersion] = useState(0);

  const refreshSettings = useCallback(async () => {
    const next = await getSettings();
    setSettings(next);
  }, []);

  const bumpVersion = useCallback(() => {
    setDataVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await initDatabase();
        const initialSettings = await getSettings();
        if (mounted) {
          setSettings(initialSettings);
          setReady(true);
        }
      } catch (e) {
        if (mounted) {
          setError(e instanceof Error ? e.message : '데이터베이스 초기화 실패');
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const value = useMemo(
    () => ({ ready, settings, refreshSettings, bumpVersion, dataVersion }),
    [ready, settings, refreshSettings, bumpVersion, dataVersion],
  );

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorTitle}>시작할 수 없습니다</Text>
        <Text style={styles.errorBody}>{error}</Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#0D9488" />
        <Text style={styles.loading}>SnapSplit 준비 중…</Text>
      </View>
    );
  }

  return <DatabaseContext.Provider value={value}>{children}</DatabaseContext.Provider>;
}

export function useDatabase() {
  const ctx = useContext(DatabaseContext);
  if (!ctx) throw new Error('useDatabase must be used within DatabaseProvider');
  return ctx;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDFA',
    padding: 24,
  },
  loading: { marginTop: 12, color: '#475569' },
  errorTitle: { fontSize: 18, fontWeight: '700', color: '#B91C1C', marginBottom: 8 },
  errorBody: { color: '#475569', textAlign: 'center' },
});