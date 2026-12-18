/**
 * Layout del área autenticada (grupo `(app)`).
 * Todas las rutas hijas requieren token; el guard está en `AppNavigator`.
 *
 * Las pestañas principales viven en `(tabs)` y comparten la barra inferior.
 * El historial de rondas se apila encima de las pestañas y el escáner QR se
 * presenta como modal para no perder la pestaña activa.
 */

import { Stack } from 'expo-router';

export default function AppGroupLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="historial" />
      <Stack.Screen name="scan" options={{ presentation: 'modal' }} />
    </Stack>
  );
}
