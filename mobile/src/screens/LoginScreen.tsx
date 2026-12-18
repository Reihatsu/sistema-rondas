/**
 * Pantalla de inicio de sesión.
 *
 * Envía las credenciales a `AuthProvider.login`, que persiste el JWT y hace
 * que `AppNavigator` muestre el área autenticada.
 */

import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getErrorMessage } from '@/api/client';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Radii, Shadows, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/hooks/use-theme';

type FieldName = 'email' | 'password';

export default function LoginScreen() {
  const { login } = useAuth();
  const theme = useTheme();

  const passwordInputRef = useRef<TextInputInstance>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focusedField, setFocusedField] = useState<FieldName | null>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !isSubmitting;

  async function handleSubmit() {
    if (!canSubmit) {
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      await login(email, password);
      // Si la autenticación es correcta, el guard de navegación desmonta esta
      // pantalla y muestra `(app)/index`.
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  function inputStyle(field: FieldName) {
    return [
      styles.input,
      {
        backgroundColor: theme.backgroundElement,
        borderColor: focusedField === field ? theme.accent : theme.border,
        color: theme.text,
      },
    ];
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.content}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <ThemedText type="label" style={{ color: theme.accentText }}>
                SISTEMA DE RONDAS
              </ThemedText>
              <ThemedText type="subtitle">Iniciar sesión</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.headerHint}>
                Use la cuenta asignada por su empresa para registrar rondas y checkpoints.
              </ThemedText>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}>
              <View style={styles.form}>
                <View style={styles.field}>
                  <ThemedText type="label" themeColor="textSecondary">
                    Correo electrónico
                  </ThemedText>
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    placeholder="guardia@empresa.com"
                    placeholderTextColor={theme.muted}
                    style={inputStyle('email')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    returnKeyType="next"
                    editable={!isSubmitting}
                    accessibilityLabel="Correo electrónico"
                    onFocus={() => setFocusedField('email')}
                    onBlur={() => setFocusedField(null)}
                    onSubmitEditing={() => passwordInputRef.current?.focus()}
                  />
                </View>

                <View style={styles.field}>
                  <ThemedText type="label" themeColor="textSecondary">
                    Contraseña
                  </ThemedText>
                  <TextInput
                    ref={passwordInputRef}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••••••"
                    placeholderTextColor={theme.muted}
                    style={inputStyle('password')}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="go"
                    editable={!isSubmitting}
                    accessibilityLabel="Contraseña"
                    onFocus={() => setFocusedField('password')}
                    onBlur={() => setFocusedField(null)}
                    onSubmitEditing={() => {
                      void handleSubmit();
                    }}
                  />
                </View>

                {errorMessage !== null && (
                  <View
                    style={[
                      styles.errorBox,
                      {
                        borderColor: theme.danger,
                        backgroundColor: theme.dangerSoft,
                      },
                    ]}>
                    <ThemedText type="small" style={{ color: theme.danger }}>
                      {errorMessage}
                    </ThemedText>
                  </View>
                )}

                <Button
                  variant="primary"
                  label="Iniciar sesión"
                  accessibilityLabel="Iniciar sesión"
                  loading={isSubmitting}
                  disabled={!canSubmit}
                  onPress={() => {
                    void handleSubmit();
                  }}
                  style={styles.submitButton}
                />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
  },
  content: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.six,
    gap: Spacing.five,
  },
  header: {
    gap: Spacing.two,
  },
  headerHint: {
    maxWidth: 420,
  },
  card: {
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: Spacing.four,
    ...Shadows.card,
  },
  form: {
    gap: Spacing.three,
  },
  field: {
    gap: Spacing.one,
  },
  input: {
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  errorBox: {
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  submitButton: {
    marginTop: Spacing.two,
  },
});
