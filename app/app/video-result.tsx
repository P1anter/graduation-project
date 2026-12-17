import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import CompareSlider from '../components/compare-slider';
import EvidenceTags from '../components/evidence-tags';
import FrameChart, { formatSec, formatTime, frameColor } from '../components/frame-chart';
import MetadataCard from '../components/metadata-card';
import { ShareCard, useResultShare } from '../components/share-card';
import theme from '../constants/theme';
import { fetchVideoStatus, isProvenanceVerdict, VideoFrame, VideoStatus } from '../services/api';

const POLL_MS = 1000;
const WARNING = '#FFB547';

const percentText = (value?: number) => `${(value ?? 0).toFixed(1)}%`;

const frameVerdict = (frame: VideoFrame) => {
  if (!frame.face_detected) return '얼굴 없음 · 참고';
  return frame.label === 'fake' ? 'FAKE' : 'REAL';
};

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, color ? { color } : null]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function VideoResultScreen() {
  const { videoId } = useLocalSearchParams<{ videoId: string }>();
  const [video, setVideo] = useState<VideoStatus | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const shareCard = useResultShare();

  // 이미지(장면 썸네일, 가장 의심되는 장면)까지 포함해 결과 조회. 아직 진행 중이면 끝날 때까지 다시 확인
  useEffect(() => {
    if (!videoId) {
      setNotFound(true);
      return;
    }

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const data = await fetchVideoStatus(videoId, true);
        if (stopped) return;

        if (data === null) {
          setNotFound(true);
          return;
        }

        setVideo(data);
        if (data.status === 'done' || data.status === 'failed') return;
      } catch (error) {
        console.log(error);
      }

      if (!stopped) timer = setTimeout(load, POLL_MS);
    };

    load();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [videoId]);

  if (notFound || video?.status === 'failed') {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="alert-circle-outline" size={52} color={WARNING} />
        <Text style={styles.emptyTitle}>
          {notFound ? '분석 결과를 찾을 수 없습니다' : '영상을 분석하지 못했습니다'}
        </Text>
        <Text style={styles.emptyText}>
          {notFound
            ? '서버가 다시 시작되면 이전 결과는 사라집니다. 영상을 다시 분석해 주세요.'
            : video?.error ?? '분석 중 오류가 발생했습니다.'}
        </Text>
        <Pressable style={[styles.btn, styles.fullWidth]} onPress={() => router.back()}>
          <Text style={styles.btnText}>돌아가기</Text>
        </Pressable>
      </View>
    );
  }

  if (!video || video.status !== 'done') {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.loadingText}>결과를 불러오는 중...</Text>
      </View>
    );
  }

  const isFake = video.label === 'fake';
  // 출처 정보(C2PA 또는 메타데이터의 AI 생성 표시)로 가짜 판정한 경우
  const byProvenance = isProvenanceVerdict(video);
  // 얼굴이 잡힌 장면이 거의 없으면 판정을 믿기 어려우므로 '확인 필요' (출처 정보로 판정한 경우는 제외)
  const reliable = !!video.face_detected || byProvenance;
  const verdictText = !reliable ? '확인 필요' : isFake ? 'FAKE' : 'REAL';
  const verdictColor = !reliable ? WARNING : isFake ? theme.danger : theme.success;
  const probabilityLabel = byProvenance
    ? '모델 분석 확률 (참고)'
    : reliable
    ? '영상 딥페이크 확률'
    : '참고용 딥페이크 확률 (얼굴 없이 분석)';
  // 히트맵은 모델이 가짜로 판단했고 얼굴이 잡혔을 때만 (가장 의심되는 장면 기준)
  const showHeatmap =
    video.model_label === 'fake' && !!video.face_detected && !!video.key_face_image && !!video.key_heatmap_image;
  const keyFrame = video.frames.find((f) => f.index === video.key_frame_index);
  const frame = video.frames.find((f) => f.index === (selected ?? video.key_frame_index));

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* 가장 의심되는 장면 */}
      <View style={styles.imageBox}>
        {video.key_frame_image ? (
          <Image source={{ uri: video.key_frame_image }} style={styles.image} resizeMode="contain" />
        ) : (
          <Ionicons name="film-outline" size={48} color={theme.subText} />
        )}
        {keyFrame && (
          <View style={styles.imageBadge}>
            <Text style={styles.imageBadgeText}>
              가장 의심되는 장면 · {formatSec(keyFrame.time_sec)} · {percentText(keyFrame.fake_probability)}
            </Text>
          </View>
        )}
      </View>

      {/* 종합 판정 */}
      <View style={styles.resultCard}>
        <Text style={[styles.resultText, { color: verdictColor }]}>{verdictText}</Text>
        {!!video.result_title && <Text style={styles.resultTitle}>{video.result_title}</Text>}
        <Text style={styles.probLabel}>{probabilityLabel}</Text>
        <Text style={styles.percent}>{percentText(video.fake_probability)}</Text>

        {byProvenance && (
          <View style={[styles.warnBox, styles.fakeBox]}>
            <Ionicons name="alert-circle" size={18} color={theme.danger} />
            <Text style={[styles.warnText, { color: theme.danger }]}>
              {video.verdict_basis === 'c2pa'
                ? '영상 파일의 C2PA 출처 정보(서명 있음)에 AI 생성·편집이 기록되어 있어 가짜로 판정했습니다.'
                : '영상 파일 메타데이터에 AI 도구로 만들었다는 표시가 있어 가짜로 판정했습니다. (서명 없는 정보)'}
            </Text>
          </View>
        )}

        {!!video.source?.notice && (
          <View style={[styles.warnBox, styles.infoBox]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.accent} />
            <Text style={[styles.warnText, { color: theme.accent }]}>{video.source.notice}</Text>
          </View>
        )}

        {!reliable && (
          <View style={styles.warnBox}>
            <Ionicons name="warning-outline" size={18} color={WARNING} />
            <Text style={styles.warnText}>
              얼굴이 잡힌 장면이 거의 없어 판정을 믿기 어렵습니다. 얼굴이 크게 나온 영상으로 다시
              시도해 주세요.
            </Text>
          </View>
        )}

        <View style={styles.line} />
        <Text style={styles.summary}>{video.summary}</Text>
      </View>

      {/* 가장 의심되는 장면의 의심 영역 (모델이 가짜로 판단했을 때만) */}
      {showHeatmap && keyFrame && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>가장 의심되는 장면의 의심 영역</Text>
          <Text style={styles.cardDesc}>
            {formatSec(keyFrame.time_sec)} 장면 · 딥페이크 확률 {percentText(keyFrame.fake_probability)}
          </Text>
          <CompareSlider originalUri={video.key_face_image!} overlayUri={video.key_heatmap_image!} />
        </View>
      )}

      {/* 요약 숫자 */}
      <View style={styles.statRow}>
        <Stat label="영상 길이" value={formatTime(video.duration_sec)} />
        <Stat label="분석 장면" value={`${video.analyzed_frames ?? 0}개`} />
        <Stat
          label="FAKE 장면"
          value={`${video.fake_frames ?? 0} / ${video.used_frames ?? 0}`}
          color={theme.danger}
        />
      </View>

      {/* 장면별 그래프 */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>장면별 딥페이크 확률</Text>
        <Text style={styles.cardDesc}>막대나 아래 장면을 누르면 그 장면을 볼 수 있습니다.</Text>
        <FrameChart
          frames={video.frames}
          duration={video.analyzed_sec ?? video.duration_sec}
          selectedIndex={frame?.index}
          onSelect={setSelected}
        />
      </View>

      {/* 선택한 장면 */}
      {frame && (
        <View style={[styles.card, styles.frameCard]}>
          {frame.thumbnail ? (
            <Image source={{ uri: frame.thumbnail }} style={styles.frameImage} />
          ) : (
            <View style={[styles.frameImage, styles.placeholder]}>
              <Ionicons name="image-outline" size={28} color={theme.subText} />
            </View>
          )}

          <View style={styles.frameBody}>
            <Text style={styles.frameTime}>
              {formatSec(frame.time_sec)} 장면
              {frame.index === video.key_frame_index ? ' · 가장 의심' : ''}
            </Text>

            {frame.status === 'done' ? (
              <>
                <Text style={[styles.frameLabel, { color: frameColor(frame) }]}>
                  {frameVerdict(frame)} {percentText(frame.fake_probability)}
                </Text>
                <Text style={styles.frameSub}>
                  전역 {percentText(frame.baseline_fake_probability)} · 국소{' '}
                  {percentText(frame.detail_fake_probability)}
                </Text>
                {!frame.face_detected && (
                  <Text style={styles.frameSub}>얼굴을 찾지 못해 장면 전체로 분석</Text>
                )}
              </>
            ) : (
              <Text style={styles.frameSub}>이 장면은 분석하지 못했습니다</Text>
            )}
          </View>
        </View>
      )}

      {/* 장면 목록 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
      >
        {video.frames.map((f) => (
          <Pressable
            key={f.index}
            style={[styles.stripItem, f.index === frame?.index && styles.stripItemSelected]}
            onPress={() => setSelected(f.index)}
            disabled={f.status !== 'done'}
          >
            {f.thumbnail ? (
              <Image source={{ uri: f.thumbnail }} style={styles.stripImage} />
            ) : (
              <View style={[styles.stripImage, styles.placeholder]} />
            )}
            <Text style={[styles.stripPercent, { color: frameColor(f) }]}>
              {f.status === 'done' ? `${Math.round(f.fake_probability ?? 0)}%` : '-'}
            </Text>
            <Text style={styles.stripTime}>{formatSec(f.time_sec)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* 판정 근거 태그 (실제 분석값) */}
      <EvidenceTags tags={video.evidence ?? []} />

      {/* 분석 요약 */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>분석 요약</Text>
        {(video.reasons ?? []).map((reason, index) => (
          <Text key={index} style={styles.reason}>
            • {reason}
          </Text>
        ))}
        {!!video.llm_explanation && <Text style={styles.explanation}>{video.llm_explanation}</Text>}
      </View>

      {/* 메타데이터 (C2PA) */}
      <MetadataCard metadata={video.metadata} source={video.source} />

      {/* 결과 카드 공유 */}
      <Pressable
        style={[styles.shareBtn, shareCard.busy && styles.disabled]}
        onPress={shareCard.share}
        disabled={shareCard.busy}
      >
        {shareCard.busy ? (
          <ActivityIndicator color={theme.accent} />
        ) : (
          <>
            <Ionicons name="share-social-outline" size={18} color={theme.accent} />
            <Text style={styles.shareBtnText}>결과 카드 공유</Text>
          </>
        )}
      </Pressable>
      {!!shareCard.notice && <Text style={styles.notice}>{shareCard.notice}</Text>}
      {shareCard.visible && (
        <ShareCard
          ref={shareCard.ref}
          data={{
            kindLabel: '영상',
            imageUri: video.key_face_image ?? video.key_frame_image,
            // 히트맵이 있으면 가장 의심되는 장면의 '왼쪽 원본 반 + 오른쪽 의심 영역 반'
            split: showHeatmap
              ? { originalUri: video.key_face_image!, overlayUri: video.key_heatmap_image! }
              : undefined,
            verdict: verdictText,
            verdictColor,
            probability: video.fake_probability,
            probabilityLabel,
            summary: video.summary,
            tags: video.evidence,
          }}
        />
      )}

      <Pressable style={styles.subBtn} onPress={() => router.back()}>
        <Text style={styles.subBtnText}>다른 영상 분석하기</Text>
      </Pressable>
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
    paddingBottom: 40,
  },

  center: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  loadingText: {
    color: theme.subText,
    fontSize: 14,
    marginTop: 14,
  },

  imageBox: {
    width: '100%',
    height: 280,
    borderRadius: 24,
    backgroundColor: theme.card,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },

  image: {
    width: '100%',
    height: '100%',
  },

  imageBadge: {
    position: 'absolute',
    left: 12,
    bottom: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },

  imageBadgeText: {
    color: theme.text,
    fontSize: 12,
    fontWeight: '700',
  },

  resultCard: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 22,
    marginTop: 16,
    borderWidth: 1,
    borderColor: theme.border,
  },

  resultText: {
    fontSize: 40,
    fontWeight: '900',
  },

  resultTitle: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },

  probLabel: {
    color: theme.subText,
    fontSize: 14,
    marginTop: 8,
  },

  percent: {
    color: theme.text,
    fontSize: 32,
    fontWeight: '800',
    marginTop: 4,
  },

  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,181,71,0.4)',
    backgroundColor: 'rgba(255,181,71,0.08)',
  },

  warnText: {
    flex: 1,
    color: WARNING,
    fontSize: 13,
    lineHeight: 19,
  },

  fakeBox: {
    borderColor: 'rgba(255,77,109,0.4)',
    backgroundColor: 'rgba(255,77,109,0.08)',
  },

  infoBox: {
    borderColor: 'rgba(0,212,255,0.4)',
    backgroundColor: 'rgba(0,212,255,0.08)',
  },

  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.accent,
    marginTop: 22,
  },

  shareBtnText: {
    color: theme.accent,
    fontSize: 16,
    fontWeight: '700',
  },

  notice: {
    color: WARNING,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
  },

  disabled: {
    opacity: 0.45,
  },

  line: {
    height: 1,
    backgroundColor: theme.border,
    marginVertical: 16,
  },

  summary: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 22,
  },

  statRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },

  stat: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.border,
  },

  statValue: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '800',
  },

  statLabel: {
    color: theme.subText,
    fontSize: 12,
    marginTop: 4,
  },

  card: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 20,
    marginTop: 12,
    borderWidth: 1,
    borderColor: theme.border,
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

  frameCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },

  frameImage: {
    width: 96,
    height: 96,
    borderRadius: 14,
    backgroundColor: theme.card2,
  },

  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  frameBody: {
    flex: 1,
  },

  frameTime: {
    color: theme.subText,
    fontSize: 13,
  },

  frameLabel: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 4,
  },

  frameSub: {
    color: theme.subText,
    fontSize: 13,
    marginTop: 4,
  },

  strip: {
    gap: 8,
    paddingVertical: 12,
  },

  stripItem: {
    width: 64,
    alignItems: 'center',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: 'transparent',
  },

  stripItemSelected: {
    borderColor: theme.accent,
    backgroundColor: theme.card,
  },

  stripImage: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: theme.card2,
  },

  stripPercent: {
    fontSize: 12,
    fontWeight: '800',
    marginTop: 4,
  },

  stripTime: {
    color: theme.subText,
    fontSize: 10,
  },

  reason: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },

  explanation: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 22,
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: theme.card2,
  },

  emptyTitle: {
    color: theme.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 16,
  },

  emptyText: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 24,
  },

  btn: {
    backgroundColor: theme.primary,
    paddingVertical: 18,
    borderRadius: 18,
    alignItems: 'center',
  },

  fullWidth: {
    alignSelf: 'stretch',
  },

  btnText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },

  subBtn: {
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.border,
    marginTop: 22,
  },

  subBtnText: {
    color: theme.subText,
    fontSize: 15,
    fontWeight: '700',
  },
});
