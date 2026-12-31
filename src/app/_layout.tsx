import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { DatabaseProvider } from '@/context/DatabaseContext';

export default function RootLayout() {
  return (
    <DatabaseProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="trip/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="daily/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="trip/[tripId]/add" options={{ presentation: 'modal' }} />
        <Stack.Screen name="trip/[tripId]/edit/[expenseId]" options={{ presentation: 'modal' }} />
      </Stack>
    </DatabaseProvider>
  );
}