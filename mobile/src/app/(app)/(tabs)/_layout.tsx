/**
 * Pestañas principales del área autenticada.
 *
 * La barra inferior es propia (`AppTabBar`) para mostrar el botón central de
 * escaneo al guardia y adaptar las pestañas visibles según el rol:
 *
 * - `GUARD`: Inicio · Tareas · [Escanear] · Rondas · Perfil.
 * - Resto de roles: Inicio · Tareas · Puntos · Perfil.
 */

import { Tabs } from 'expo-router/tabs';

import { AppTabBar } from '@/components/app-tab-bar';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <AppTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
      <Tabs.Screen name="tareas" options={{ title: 'Tareas' }} />
      <Tabs.Screen name="rondas" options={{ title: 'Rondas' }} />
      <Tabs.Screen name="puntos" options={{ title: 'Puntos' }} />
      <Tabs.Screen name="perfil" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}