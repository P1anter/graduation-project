import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import CompareSlider from '../components/compare-slider';
import EvidenceTags from '../components/evidence-tags';
import MetadataCard from '../components/metadata-card';
import { ShareCard, useResultShare } from '../components/share-card';
import theme from '../constants/theme';
import { AnalysisResult, fetchBatchItem, fetchJobResult, isProvenanceVerdict } from '../services/api';

const WARNING = '#FFB547';

const percent = (value?: number) => `${(value ?? 0).toFixed(1)}%`;

export default function ResultScreen() {
  // jobId: 한 장 분석·링크 분석 / batchId + index: 여러 장 분석 중 한 장
  const { jobId, batchId, index, imageUri } = useLocalSearchParams<{
    jobId?: string;
    batchId?: string;
    index?: string;
    imageUri?: string;
  }>();

  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shareCard = useResultShare();

  // 이미지(미리보기·얼굴·히트맵)까지 포함한 결과를 서버에서 받아옴
  useEffect(() => {
    let stopped = false;

    const load = async () => {
      try {
        const data = jobId
          ? await fetchJobResult(jobId, true)
          : batchId
          ? await fetchBatchItem(batchId, Number(index), true)
          : null;
        if (stopped) return;

        if (!data) {
          setError('분석 결과를 찾을 수 없습니다. 서버가 다시 시작되면 이전 결과는 사라집니다.');
        } else if (data.status === 'failed') {
          setError(`분석하지 못했습니다. ${data.error ?? ''}`.trim());
        } else {
          setResult(data);
        }
      } catch (e) {
        console.log(e);
        if (!stopped) setError('서버에서 결과를 받아오지 못했습니다. 연결 상태를 확인해 주세요.');
      }
    };

    load();

    return () => {
      stopped = true;
    };
  }, [jobId, batchId, index]);

  if (error) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="alert-circle-outline" size={52} color={WARNING} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={[styles.btn, styles.fullWidth]} onPress={() => router.back()}>
          <Text style={styles.btnText}>돌아가기</Text>
        </Pressable>
      </View>
    );
  }

  if (!result) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  // 출처 정보(C2PA 또는 메타데이터의 AI 생성 표시)로 가짜 판정한 경우
  const byProvenance = isProvenanceVerdict(result);
  // 얼굴을 못 찾았으면 모델 판정을 믿기 어려움 → '확인 필요' (출처 정보로 판정한 경우는 제외)
  const reliable = result.face_detected || byProvenance;
  const isFake = result.label === 'fake';
  const verdict = !reliable ? '확인 필요' : isFake ? 'FAKE' : 'REAL';
  const verdictColor = !reliable ? WARNING : isFake ? theme.danger : theme.success;
  const probabilityLabel = byProvenance ? '모델 분석 확률 (참고)' : '딥페이크 확률';
  // 히트맵은 모델이 가짜로 판단했고 얼굴을 찾았을 때만
  const showHeatmap =
    result.model_label === 'fake' && result.face_detected && !!result.face_image && !!result.heatmap_image;
  const displayUri = result.preview_image ?? imageUri;
  const reportImage = result.source?.type === 'url' ? result.source.media_url : imageUri;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>분석 결과</Text>

      {showHeatmap ? (
        <CompareSlider originalUri={result.face_image!} overlayUri={result.heatmap_image!} />
      ) : (
        <View style={styles.imageBox}>
          {!!displayUri && <Image source={{ uri: displayUri }} style={styles.image} resizeMode="contain" />}
        </View>
      )}

      <View style={styles.resultCard}>
        <Text style={[styles.resultText, { color: verdictColor }]}>{verdict}</Text>
        {!!result.result_title && <Text style={styles.resultTitle}>{result.result_title}</Text>}

        <Text style={styles.probText}>{probabilityLabel}</Text>
        <Text style={styles.percent}>{percent(result.fake_probability)}</Text>

        {byProvenance && (
          <View style={[styles.banner, styles.bannerFake]}>
            <Ionicons name="alert-circle" size={18} color={theme.danger} />
            <Text style={[styles.bannerText, { color: theme.danger }]}>
              {result.verdict_basis === 'c2pa'
                ? '파일의 C2PA 출처 정보(서명 있음)에 AI 생성·편집이 기록되어 있어 가짜로 판정했습니다.'
                : '파일 메타데이터에 AI 도구로 만들었다는 표시가 있어 가짜로 판정했습니다. (서명 없는 정보)'}
            </Text>
          </View>
        )}
        {!!result.source?.notice && (
          <View style={[styles.banner, styles.bannerInfo]}>
            <Ionicons name="information-circle-outline" size={18} color={theme.accent} />
            <Text style={[styles.bannerText, { color: theme.accent }]}>{result.source.notice}</Text>
          </View>
        )}
        {!reliable && (
          <View style={[styles.banner, styles.bannerWarn]}>
            <Ionicons name="warning-outline" size={18} color={WARNING} />
            <Text style={[styles.bannerText, { color: WARNING }]}>
              얼굴을 찾지 못해 사진 전체로 분석했습니다. 판정을 믿기 어렵습니다.
            </Text>
          </View>
        )}

        <View style={styles.line} />

        <Text style={styles.desc}>{result.summary || 'AI 분석 요약을 불러오지 못했습니다.'}</Text>
      </View>

      <EvidenceTags tags={result.evidence ?? []} />
      <MetadataCard metadata={result.metadata} source={result.source} />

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
            kindLabel: '사진',
            imageUri: result.face_image ?? displayUri,
            // 히트맵이 있으면 결과 화면 슬라이더의 처음 모습(왼쪽 원본 반 + 오른쪽 의심 영역 반)으로
            split: showHeatmap
              ? { originalUri: result.face_image!, overlayUri: result.heatmap_image! }
              : undefined,
            verdict,
            verdictColor,
            probability: result.fake_probability,
            probabilityLabel,
            summary: result.summary,
            tags: result.evidence,
          }}
        />
      )}

      <Pressable
        style={styles.btn}
        onPress={() =>
          router.push({
            pathname: '/report',
            params: {
              imageUri: reportImage ?? '',
              label: result.label ?? '',
              resultTitle: result.result_title ?? '',
              fakeProbability: String(result.fake_probability),
              baselineProbability: String(result.baseline_fake_probability),
              detailProbability: String(result.detail_fake_probability),
              summary: result.summary ?? '',
              reasons: JSON.stringify(result.reasons ?? []),
              llmExplanation: result.llm_explanation ?? '',
            },
          })
        }
      >
        <Text style={styles.btnText}>AI 리포트 보기</Text>
      </Pressable>

      <Pressable style={styles.subBtn} onPress={() => router.replace('/')}>
        <Text style={styles.subBtnText}>처음으로</Text>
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
  title: {
    color: theme.text,
    fontSize: 27,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 20,
  },
  imageBox: {
    width: '100%',
    height: 310,
    borderRadius: 24,
    backgroundColor: theme.card,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  resultCard: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: theme.border,
    marginTop: 24,
  },
  resultText: {
    fontSize: 38,
    fontWeight: '900',
  },
  resultTitle: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  probText: {
    color: theme.subText,
    fontSize: 14,
    marginTop: 14,
  },
  percent: {
    color: theme.text,
    fontSize: 32,
    fontWeight: '800',
    marginTop: 4,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  bannerFake: {
    borderColor: 'rgba(255,77,109,0.4)',
    backgroundColor: 'rgba(255,77,109,0.08)',
  },
  bannerWarn: {
    borderColor: 'rgba(255,181,71,0.4)',
    backgroundColor: 'rgba(255,181,71,0.08)',
  },
  bannerInfo: {
    borderColor: 'rgba(0,212,255,0.4)',
    backgroundColor: 'rgba(0,212,255,0.08)',
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  line: {
    height: 1,
    backgroundColor: theme.border,
    marginVertical: 18,
  },
  desc: {
    color: theme.subText,
    fontSize: 15,
    lineHeight: 23,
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
    marginTop: 24,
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
  btn: {
    backgroundColor: theme.primary,
    paddingVertical: 17,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 16,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  btnText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },
  subBtn: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  subBtnText: {
    color: theme.subText,
    fontSize: 14,
  },
  disabled: {
    opacity: 0.45,
  },
  errorText: {
    color: theme.subText,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 24,
  },
});
