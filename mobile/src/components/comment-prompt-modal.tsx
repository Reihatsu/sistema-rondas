/**
 * Modal reutilizable para pedir un comentario obligatorio.
 *
 * Se usa al pausar (motivo de la pausa), al cancelar (motivo de la
 * cancelación) y para añadir una nota operativa a la ronda. En Android
 * `Alert.prompt` no existe, por eso el formulario se implementa con `Modal`.
 */

import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Radii, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface CommentPromptModalProps {
  visible: boolean;
  title: string;
  description?: string;
  label: string;
  placeholder: string;
  confirmLabel: string;
  minLength?: number;
  maxLength?: number;
  /** Pinta el botón de confirmación en rojo (cancelar ronda). */
  destructive?: boolean;
  isSubmitting?: boolean;
  error?: string | null;
  onCancel: () => void;
  onSubmit: (text: string) => void;
}

export function CommentPromptModal({
  visible,
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  minLength = 2,
  maxLength = 1000,
  destructive = false,
  isSubmitting = false,
  error = null,
  onCancel,
  onSubmit,
}: CommentPromptModalProps) {
  const theme = useTheme();
  const [text, setText] = useState('');

  // Cada vez que se abre el modal se empieza con el campo vacío.
  useEffect(() => {
    if (visible) {
      setText('');
    }
  }, [visible]);

  const trimmed = text.trim();
  const canSubmit = trimmed.length >= minLength && !isSubmitting;

  function handleSubmit() {
    if (canSubmit) {
      onSubmit(trimmed);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Cerrar formulario"
          onPress={isSubmitting ? undefined : onCancel}
        />

        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
            },
          ]}>
          <ThemedText type="heading">{title}</ThemedText>

          {description ? (
            <ThemedText type="small" themeColor="textSecondary">
              {description}
            </ThemedText>
          ) : null}

          <ThemedText type="label" themeColor="textSecondary">
            {label}
          </ThemedText>

          <TextInput
            accessibilityLabel={label}
            autoFocus
            multiline
            value={text}
            onChangeText={setText}
            placeholder={placeholder}
            placeholderTextColor={theme.textSecondary}
            maxLength={maxLength}
            editable={!isSubmitting}
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.background,
                borderColor: theme.border,
              },
            ]}
          />

          <ThemedText type="caption" themeColor="textSecondary" style={styles.counter}>
            {trimmed.length}/{maxLength}
          </ThemedText>

          {error ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {error}
            </ThemedText>
          ) : null}

          <View style={styles.actions}>
            <Button
              variant="secondary"
              label="Volver"
              accessibilityLabel="Cancelar y volver a la ronda"
              disabled={isSubmitting}
              onPress={onCancel}
              style={styles.secondaryButton}
            />

            <Button
              variant={destructive ? 'danger' : 'primary'}
              label={confirmLabel}
              accessibilityLabel={confirmLabel}
              disabled={!canSubmit}
              loading={isSubmitting}
              onPress={handleSubmit}
              style={styles.primaryButton}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    borderWidth: 1,
    borderRadius: Radii.lg,
    padding: Spacing.four,
    gap: Spacing.two,
    ...Shadows.floating,
  },
  input: {
    minHeight: 96,
    maxHeight: 180,
    borderWidth: 1,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  counter: {
    textAlign: 'right',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  secondaryButton: {
    flex: 1,
  },
  primaryButton: {
    flex: 1.4,
  },
});

