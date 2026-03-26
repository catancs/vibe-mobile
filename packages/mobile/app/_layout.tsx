import { Buffer } from 'buffer';

// Polyfill Buffer globally — React Native's Hermes doesn't expose it by default.
if (typeof global.Buffer === 'undefined') {
  (global as Record<string, unknown>).Buffer = Buffer;
}

import { Stack } from 'expo-router';
import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { useSessionStore } from '../src/store/sessions';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function RootLayout() {
  const loadSessions = useSessionStore((s) => s.loadSessions);

  useEffect(() => {
    Notifications.requestPermissionsAsync();
    loadSessions();
  }, []);

  return (
    <Stack
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: '#262626' },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: '#1E1E1E' },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Vibe' }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Session' }} />
      <Stack.Screen name="session/demo" options={{ title: 'Demo Session' }} />
    </Stack>
  );
}
