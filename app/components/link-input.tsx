import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import theme from '../constants/theme';
import { extractLink, isWebLink } from '../services/api';
import { linkErrorMessage } from '../services/link-flow';

const WARNING = '#FFB547';

type Props = {
  title: string;
  description: string;
  buttonLabel: string;
  onSubmit: (url: string) => Promise<void>; // 실패하면 Error 를 던짐 → 문구를 화면에 표시
  disabled?: boolean;
};

// 링크(URL) 입력: 이미지·영상 주소 또는 기사·SNS 페이지 주소 → 서버가 받아서 분석
export default function LinkInput({ title, description, buttonLabel, onSubmit, disabled }: Props) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const trimmed = url.trim();
    if (!isWebLink(trimmed)) {
      setError('http:// 또는 https:// 로 시작하는 주소를 입력해 주세요.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      setUrl('');
    } catch (e) {
      console.log(e);
      // 연결 실패(TypeError 등)는 공통 문구, 서버가 보낸 안내는 그대로
      setError(linkErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // 복사한 링크 붙여넣기 (인스타그램: 게시물의 공유 → 링크 복사)
  const paste = async () => {
    try {
      const link = extractLink(await Clipboard.getStringAsync());
      if (!link) {
        setError('복사한 링크가 없습니다. 링크를 복사한 뒤 다시 눌러 주세요.');
        return;
      }
      setUrl(link);
      setError(null);
    } catch (e) {
      console.log(e);
      setError('복사한 내용을 읽지 못했습니다. 입력칸을 길게 눌러 직접 붙여 넣어 주세요.');
    }
  };

  const blocked = disabled || busy;

  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Ionicons name="link-outline" size={18} color={theme.accent} />
        <Text style={styles.title}>{title}</Text>
      </View>
      <Text style={styles.desc}>{description}</Text>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={url}
          onChangeText={setUrl}
          placeholder="https://..."
          placeholderTextColor="#6B7390"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={submit}
          editable={!blocked}
        />
        <Pressable style={[styles.btn, blocked && styles.disabled]} onPress={submit} disabled={blocked}>
          {busy ? <ActivityIndicator color={theme.text} /> : <Text style={styles.btnText}>{buttonLabel}</Text>}
        </Pressable>
      </View>

      <Pressable style={[styles.pasteBtn, blocked && styles.disabled]} onPress={paste} disabled={blocked}>
        <Ionicons name="clipboard-outline" size={16} color={theme.accent} />
        <Text style={styles.pasteText}>복사한 링크 붙여넣기</Text>
      </Pressable>

      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.card,
    borderRadius: 18,
    padding: 16,
    marginTop: 14,
    borderWidth: 1,
    borderColor: theme.border,
  },

  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  title: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
  },

  desc: {
    color: theme.subText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },

  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },

  input: {
    flex: 1,
    color: theme.text,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.card2,
  },

  btn: {
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  btnText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },

  disabled: {
    opacity: 0.45,
  },

  pasteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.border,
  },

  pasteText: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '700',
  },

  error: {
    color: WARNING,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
  },
});
