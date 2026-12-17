import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import FrameChart from '../components/frame-chart';
import theme from '../constants/theme';
import { fetchVideoStatus, VideoStatus } from '../services/api';

const POLL_MS = 1000; // 영상은 수 초 안에 끝나므로 1초마다 확인
const MAX_FAILURES = 10; // 연속 실패 시(약 10초) 연결 끊김 안내
const WARNING = '#FFB547';

export default function VideoLoadingScreen() {
  const { videoId } = useLocalSearchParams<{ videoId: string }>();
  const [video, setVideo] = useState<VideoStatus | null>(null);
  const [connectionLost, setConnectionLost] = useState(false);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!videoId) {
      setFailedMessage('분석 작업 ID가 없습니다.');
      return;
    }

    let stopped = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const data = await fetchVideoStatus(videoId);
        if (stopped) return;

        if (data === null) {
          setFailedMessage(
            '서버에서 분석 작업을 찾을 수 없습니다. 서버가 다시 시작되었을 수 있습니다.'
          );
          return;
        }

        failures = 0;
        setConnectionLost(false);
        setVideo(data);

        if (data.status === 'done') {
          // 결과 화면으로 "교체" → 결과 화면에서 뒤로 가면 업로드 화면으로 돌아감
          router.replace({ pathname: '/video-result', params: { videoId } });
          return;
        }

        if (data.status === 'failed') {
          setFailedMessage(`분석 중 오류가 발생했습니다. ${data.error ?? ''}`.trim());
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
  }, [videoId]);

  if (failedMessage) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="alert-circle-outline" size={52} color={WARNING} />
        <Text style={styles.failTitle}>영상을 분석하지 못했습니다</Text>
        <Text style={styles.failText}>{failedMessage}</Text>
        <Pressable style={styles.btn} onPress={() => router.back()}>
          <Text style={styles.btnText}>돌아가기</Text>
        </Pressable>
      </View>
    );
  }

  const total = video?.total ?? 0;
  const done = video?.done ?? 0;
  const percent = total > 0 ? (done / total) * 100 : 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <ActivityIndicator size="large" color={theme.accent} />

      <Text style={styles.title}>AI 영상 분석 중</Text>
      <Text style={styles.count}>{video ? `장면 ${done} / ${total}` : '영상 정보 확인 중...'}</Text>

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${percent}%` }]} />
      </View>

      {connectionLost && (
        <Text style={styles.warning}>
          서버 응답이 없습니다. 연결 상태를 확인해 주세요. (계속 다시 시도 중)
        </Text>
      )}

      {video && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>장면별 딥페이크 확률</Text>
          <Text style={styles.cardDesc}>분석이 끝난 장면부터 그래프에 표시됩니다.</Text>
          <FrameChart frames={video.frames} duration={video.analyzed_sec ?? video.duration_sec} height={130} />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg,
  },

  content: {
    padding: 22,
    paddingTop: 80,
    alignItems: 'center',
  },

  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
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

  card: {
    width: '100%',
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.border,
    marginTop: 28,
  },

  cardTitle: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },

  cardDesc: {
    color: theme.subText,
    fontSize: 13,
    marginTop: 4,
    marginBottom: 14,
  },

  failTitle: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 16,
  },

  failText: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 24,
  },

  btn: {
    alignSelf: 'stretch',
    backgroundColor: theme.primary,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
  },

  btnText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
});
