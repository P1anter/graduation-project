import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import SafeThumb from '../components/safe-thumb';
import theme from '../constants/theme';
import { BatchStatus, fetchBatchStatus, isWebLink } from '../services/api';
import { getBatchImages } from '../services/batch-store';

const POLL_MS = 2000;
const MAX_FAILURES = 5; // 연속 실패 시(약 10초) 연결 끊김 안내
const PADDING = 22;
const GAP = 10;
const COLUMNS = 4;

export default function BatchLoadingScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();

  const uris = useMemo(() => getBatchImages(batchId), [batchId]);
  const [batch, setBatch] = useState<BatchStatus | null>(null);
  const [connectionLost, setConnectionLost] = useState(false);
  const { width } = useWindowDimensions();

  const tileSize = Math.floor((width - PADDING * 2 - GAP * (COLUMNS - 1)) / COLUMNS);

  // 결과 화면으로 "교체" → 결과 화면에서 뒤로 가면 업로드 화면으로 돌아감
  const goToResult = useCallback(() => {
    router.replace({
      pathname: '/batch-result',
      params: { batchId },
    });
  }, [batchId]);

  useEffect(() => {
    if (!batchId) {
      Alert.alert('오류', '분석 작업 ID가 없습니다.');
      router.back();
      return;
    }

    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const data = await fetchBatchStatus(batchId);
        if (stopped) return;

        if (data === null) {
          Alert.alert(
            '분석 작업 없음',
            '서버에서 분석 작업을 찾을 수 없습니다. 서버가 다시 시작되었을 수 있습니다.'
          );
          router.back();
          return;
        }

        failures = 0;
        setConnectionLost(false);
        setBatch(data);

        if (data.status === 'done') {
          goToResult();
          return;
        }
      } catch (error) {
        console.log(error);
        failures += 1;
        if (failures >= MAX_FAILURES) setConnectionLost(true);
      }

      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };

    poll();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [batchId, goToResult]);

  const total = batch?.total ?? uris.length;
  const done = batch?.done ?? 0;
  const percent = total > 0 ? (done / total) * 100 : 0;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <ActivityIndicator size="large" color={theme.accent} />

        <Text style={styles.title}>AI 분석 중</Text>
        <Text style={styles.count}>
          {done} / {total}
        </Text>

        {/* 인스타그램 여러 장 게시물을 링크로 분석한 경우: 게시물 이름과 서버 안내 */}
        {!!batch?.page_title && <Text style={styles.postTitle}>{batch.page_title}</Text>}
        {!!batch?.notice && <Text style={styles.postNotice}>{batch.notice}</Text>}

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${percent}%` }]} />
        </View>

        {connectionLost && (
          <Text style={styles.warning}>
            서버 응답이 없습니다. 연결 상태를 확인해 주세요. (계속 다시 시도 중)
          </Text>
        )}

        <View style={styles.grid}>
          {Array.from({ length: total }, (_, index) => {
            const uri = uris[index];
            const status = batch?.items[index]?.status ?? 'pending';

            return (
              <View
                key={index}
                style={[styles.tile, { width: tileSize, height: tileSize }]}
              >
                <SafeThumb
                  uri={uri}
                  style={[styles.tileImage, status === 'pending' && styles.dimmed]}
                />
                {isWebLink(uri ?? '') && (
                  <View style={styles.linkBadge} pointerEvents="none">
                    <Ionicons name="link-outline" size={12} color={theme.text} />
                  </View>
                )}
                <View style={styles.statusBadge}>
                  {status === 'processing' && (
                    <ActivityIndicator size="small" color={theme.accent} />
                  )}
                  {status === 'done' && (
                    <Ionicons name="checkmark-circle" size={22} color={theme.success} />
                  )}
                  {status === 'failed' && (
                    <Ionicons name="alert-circle" size={22} color={theme.danger} />
                  )}
                  {status === 'pending' && <Text style={styles.waitText}>대기</Text>}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <Pressable
        style={[styles.btn, done === 0 && styles.disabled]}
        onPress={goToResult}
        disabled={done === 0}
      >
        <Text style={styles.btnText}>결과 먼저 보기</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg,
  },

  content: {
    padding: PADDING,
    paddingTop: 70,
    alignItems: 'center',
  },

  title: {
    color: theme.text,
    fontSize: 30,
    fontWeight: '800',
    marginTop: 24,
  },

  count: {
    color: theme.accent,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 10,
  },

  postTitle: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 12,
  },

  postNotice: {
    color: theme.subText,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 6,
  },

  progressTrack: {
    width: '100%',
    height: 10,
    borderRadius: 5,
    backgroundColor: '#333B55',
    overflow: 'hidden',
    marginTop: 18,
  },

  progressFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: theme.accent,
  },

  warning: {
    color: theme.danger,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 14,
  },

  grid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    marginTop: 28,
  },

  tile: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
  },

  tileImage: {
    width: '100%',
    height: '100%',
  },

  dimmed: {
    opacity: 0.35,
  },

  linkBadge: {
    position: 'absolute',
    left: 4,
    top: 4,
    padding: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },

  statusBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    minWidth: 26,
    height: 26,
    paddingHorizontal: 4,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  waitText: {
    color: theme.subText,
    fontSize: 11,
    fontWeight: '700',
  },

  btn: {
    backgroundColor: theme.primary,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
    marginHorizontal: PADDING,
    marginTop: 8,
    marginBottom: 20,
  },

  btnText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },

  disabled: {
    opacity: 0.45,
  },
});
