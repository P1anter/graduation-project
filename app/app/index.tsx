import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import theme from '../constants/theme';
import { analyzeUrl, checkServerHealth, extractLink } from '../services/api';
import { linkErrorMessage, openUrlAnalysis } from '../services/link-flow';

const WARNING = '#FFB547';

type ServerStatus = 'checking' | 'online' | 'offline';

const STATUS_TEXT: Record<ServerStatus, string> = {
  checking: '서버 연결 확인 중...',
  online: '서버 연결됨',
  offline: '서버 연결 안 됨 · 탭하여 다시 확인',
};

const STATUS_COLOR: Record<ServerStatus, string> = {
  checking: '#AAB3CF',
  online: theme.success,
  offline: theme.danger,
};

export default function StartScreen() {
  const [serverStatus, setServerStatus] = useState<ServerStatus>('checking');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  const checkServer = useCallback(async () => {
    setServerStatus('checking');
    setServerStatus((await checkServerHealth()) ? 'online' : 'offline');
  }, []);

  // 시작 화면에 들어올 때마다 확인
  useFocusEffect(
    useCallback(() => {
      checkServer();
    }, [checkServer])
  );

  // 복사한 링크로 바로 분석 (인스타그램: 게시물·릴스의 공유 → 링크 복사 → 앱에서 이 버튼)
  // 여러 장 게시물은 사진마다, 영상 게시물은 영상 분석, 릴스는 대표 이미지로 분석 (서버가 판단)
  const analyzeCopiedLink = async () => {
    setLinkNotice(null);
    let link: string | null = null;
    try {
      link = extractLink(await Clipboard.getStringAsync());
    } catch (error) {
      console.log(error);
    }
    if (!link) {
      setLinkNotice('복사한 링크가 없습니다. 인스타그램 게시물에서 공유 → 링크 복사 후 다시 눌러 주세요.');
      return;
    }

    setLinkBusy(true);
    try {
      openUrlAnalysis(await analyzeUrl(link));
    } catch (error) {
      console.log(error);
      setLinkNotice(linkErrorMessage(error));
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <View style={styles.logoBox}>
        <Ionicons name="scan-outline" size={70} color={theme.accent} />
      </View>

      <Text style={styles.title}>DeepSight</Text>
      <Text style={styles.subTitle}>AI 딥페이크 탐지 시스템</Text>

      <Pressable
        style={styles.statusPill}
        onPress={checkServer}
        disabled={serverStatus === 'checking'}
      >
        <View style={[styles.statusDot, { backgroundColor: STATUS_COLOR[serverStatus] }]} />
        <Text style={[styles.statusText, { color: STATUS_COLOR[serverStatus] }]}>
          {STATUS_TEXT[serverStatus]}
        </Text>
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>이미지 속 위조 흔적을 분석합니다</Text>
        <Text style={styles.cardText}>
          얼굴 영역, 피부 질감, 경계 왜곡, 입 주변 패턴을 기반으로 딥페이크 여부를 판단합니다.
        </Text>
      </View>

      <Pressable style={styles.mainBtn} onPress={() => router.push('/upload')}>
        <Text style={styles.mainBtnText}>분석 시작하기</Text>
      </Pressable>

      <View style={styles.secondaryRow}>
        <Pressable style={styles.secondaryBtn} onPress={() => router.push('/batch-upload')}>
          <Ionicons name="images-outline" size={18} color={theme.accent} />
          <Text style={styles.secondaryBtnText}>여러 장 분석</Text>
        </Pressable>
        <Pressable style={styles.secondaryBtn} onPress={() => router.push('/video-upload')}>
          <Ionicons name="videocam-outline" size={18} color={theme.accent} />
          <Text style={styles.secondaryBtnText}>영상 분석</Text>
        </Pressable>
      </View>

      <Pressable
        style={[styles.linkBtn, linkBusy && styles.disabled]}
        onPress={analyzeCopiedLink}
        disabled={linkBusy}
      >
        {linkBusy ? (
          <ActivityIndicator color={theme.accent} />
        ) : (
          <>
            <Ionicons name="clipboard-outline" size={18} color={theme.accent} />
            <Text style={styles.secondaryBtnText}>복사한 링크로 바로 분석</Text>
          </>
        )}
      </Pressable>
      <Text style={styles.linkHelp}>
        인스타그램 게시물·릴스에서 공유 → 링크 복사 후 눌러 주세요
      </Text>
      {!!linkNotice && <Text style={styles.linkNotice}>{linkNotice}</Text>}

      <Text style={styles.bottomText}>Explainable Deepfake Detection App</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.bg,
  },
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  logoBox: {
    width: 130,
    height: 130,
    borderRadius: 35,
    backgroundColor: theme.card,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 28,
  },
  title: {
    color: theme.text,
    fontSize: 42,
    fontWeight: '800',
  },
  subTitle: {
    color: theme.subText,
    fontSize: 16,
    marginTop: 8,
    marginBottom: 16,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginBottom: 28,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    width: '100%',
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 30,
  },
  cardTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 10,
  },
  cardText: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 22,
  },
  mainBtn: {
    width: '100%',
    backgroundColor: theme.primary,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
  },
  mainBtnText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  secondaryRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.primary,
  },
  secondaryBtnText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },
  linkBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.accent,
    marginTop: 12,
  },
  linkHelp: {
    color: theme.subText,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
  linkNotice: {
    color: WARNING,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
  },
  disabled: {
    opacity: 0.45,
  },
  bottomText: {
    color: theme.subText,
    fontSize: 12,
    marginTop: 22,
  },
});