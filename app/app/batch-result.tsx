import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import SafeThumb from '../components/safe-thumb';
import theme from '../constants/theme';
import {
  AnalysisResult,
  analyzeUrl,
  BatchStatus,
  fetchBatchStatus,
  fetchJobResult,
  isProvenanceVerdict,
  isWebLink,
  uploadImageToServer,
} from '../services/api';
import { getBatchImages } from '../services/batch-store';

const POLL_MS = 2000;
const RETRY_MAX_POLLS = 60; // 다시 시도 결과를 최대 약 2분 기다림
const WARNING = '#FFB547';

type Category = 'suspect' | 'normal' | 'check' | 'waiting';
type Filter = 'all' | 'suspect' | 'normal' | 'check';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'suspect', label: '의심' },
  { key: 'normal', label: '정상' },
  { key: 'check', label: '확인필요' },
];

// 얼굴을 못 찾았거나 분석에 실패한 사진은 판정을 믿기 어려우므로 '확인필요'로 분류
// (단, 출처 정보(C2PA·메타데이터)의 AI 생성 표시로 판정한 사진은 얼굴과 관계없이 판정 유지)
const categorize = (item: AnalysisResult): Category => {
  if (item.status === 'failed') return 'check';
  if (item.status !== 'done') return 'waiting';
  if (!item.face_detected && !isProvenanceVerdict(item)) return 'check';
  return item.label === 'fake' ? 'suspect' : 'normal';
};

// 정렬 순서: 판정된 사진(의심도 높은 순) → 확인필요 → 대기/분석 중
const RANK: Record<Category, number> = { suspect: 0, normal: 0, check: 1, waiting: 2 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function CountItem({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <View style={styles.countItem}>
      <View style={[styles.countDot, { backgroundColor: color }]} />
      <Text style={styles.countLabel}>{label}</Text>
      <Text style={[styles.countValue, { color }]}>{value}</Text>
    </View>
  );
}

export default function BatchResultScreen() {
  const { batchId } = useLocalSearchParams<{ batchId: string }>();

  const uris = useMemo(() => getBatchImages(batchId), [batchId]);
  const [batch, setBatch] = useState<BatchStatus | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [overrides, setOverrides] = useState<Record<number, AnalysisResult>>({}); // 다시 시도한 결과
  const [retryJobs, setRetryJobs] = useState<Record<number, string>>({}); // 다시 시도한 사진의 작업 번호
  const [retrying, setRetrying] = useState<Record<number, boolean>>({});
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // "결과 먼저 보기"로 들어온 경우 나머지 사진이 끝날 때까지 계속 갱신
  useEffect(() => {
    if (!batchId) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const data = await fetchBatchStatus(batchId);
        if (stopped) return;

        if (data === null) {
          setNotFound(true);
          return;
        }

        setBatch(data);
        if (data.status === 'done') return;
      } catch (error) {
        console.log(error);
      }

      if (!stopped) timer = setTimeout(poll, POLL_MS);
    };

    poll();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [batchId]);

  // 사진 목록이 없으면(앱 재시작 등) 서버가 알려준 장수만큼 썸네일 없이 표시
  const total = batch?.total ?? uris.length;

  const rows = useMemo(
    () =>
      Array.from({ length: total }, (_, index) => {
        const item: AnalysisResult =
          overrides[index] ?? batch?.items[index] ?? { status: 'pending' };
        return { index, uri: uris[index] as string | undefined, item, category: categorize(item) };
      })
        .sort((a, b) => {
          const rank = RANK[a.category] - RANK[b.category];
          if (rank !== 0) return rank;
          if (RANK[a.category] === 0) {
            return (b.item.fake_probability ?? 0) - (a.item.fake_probability ?? 0);
          }
          return a.index - b.index;
        }),
    [total, uris, batch, overrides]
  );

  const counts = useMemo(() => {
    const result: Record<Category, number> = { suspect: 0, normal: 0, check: 0, waiting: 0 };
    rows.forEach((row) => {
      result[row.category] += 1;
    });
    return result;
  }, [rows]);

  const finished = total - counts.waiting;
  const allDone = counts.waiting === 0;
  const visibleRows = filter === 'all' ? rows : rows.filter((row) => row.category === filter);

  // 상세 결과 화면은 작업 번호로 서버에서 결과·이미지를 직접 받아옴
  const openDetail = (index: number, uri: string | undefined) => {
    const imageUri = uri ?? '';
    router.push({
      pathname: '/result',
      params: retryJobs[index]
        ? { jobId: retryJobs[index], imageUri }
        : { batchId, index: String(index), imageUri },
    });
  };

  // 분석에 실패한 사진만 다시 요청 (사진 파일은 /predict, 링크는 /predict_url — 인스타그램 게시물도 한 장으로)
  const retry = async (index: number, uri: string) => {
    setRetrying((prev) => ({ ...prev, [index]: true }));

    let result: AnalysisResult = { status: 'failed', error: '다시 시도에 실패했습니다.' };
    try {
      const job_id = isWebLink(uri)
        ? (await analyzeUrl(uri, true)).job_id
        : (await uploadImageToServer(uri)).job_id;
      if (!job_id) throw new Error('이미지가 아닌 주소입니다.');
      setRetryJobs((prev) => ({ ...prev, [index]: job_id }));

      for (let i = 0; i < RETRY_MAX_POLLS && mounted.current; i++) {
        await sleep(POLL_MS);
        const data = await fetchJobResult(job_id).catch(() => null);
        if (data && (data.status === 'done' || data.status === 'failed')) {
          result = data;
          break;
        }
      }
    } catch (error) {
      console.log(error);
    }

    if (!mounted.current) return;
    setOverrides((prev) => ({ ...prev, [index]: result }));
    setRetrying((prev) => ({ ...prev, [index]: false }));
  };

  if (!batch && total === 0 && !notFound) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  if (notFound) {
    return (
      <View style={[styles.container, styles.center]}>
        <Ionicons name="alert-circle-outline" size={52} color={WARNING} />
        <Text style={styles.emptyTitle}>분석 결과를 찾을 수 없습니다</Text>
        <Text style={styles.emptyText}>
          서버가 다시 시작되면 이전 결과는 사라집니다. 사진을 다시 분석해 주세요.
        </Text>
        <Pressable style={[styles.btn, styles.fullWidth]} onPress={() => router.back()}>
          <Text style={styles.btnText}>돌아가기</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.summaryCard}>
        <Text style={styles.summaryTitle}>
          {allDone ? `${total}장 분석 완료` : `분석 중 ${finished} / ${total}`}
        </Text>
        {/* 인스타그램 여러 장 게시물을 링크로 분석한 경우 */}
        {!!batch?.page_title && <Text style={styles.postTitle}>{batch.page_title}</Text>}
        {!!batch?.notice && <Text style={styles.postNotice}>{batch.notice}</Text>}

        {!allDone && (
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${total > 0 ? (finished / total) * 100 : 0}%` },
              ]}
            />
          </View>
        )}

        <View style={styles.countRow}>
          <CountItem color={theme.danger} label="의심" value={counts.suspect} />
          <CountItem color={theme.success} label="정상" value={counts.normal} />
          <CountItem color={WARNING} label="확인필요" value={counts.check} />
        </View>
      </View>

      <View style={styles.filterRow}>
        {FILTERS.map(({ key, label }) => {
          const active = filter === key;
          const count = key === 'all' ? total : counts[key];

          return (
            <Pressable
              key={key}
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => setFilter(key)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {label} {count}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {visibleRows.length === 0 && (
        <Text style={styles.noneText}>해당하는 사진이 없습니다.</Text>
      )}

      {visibleRows.map(({ index, uri, item, category }) => {
        const canOpen = item.status === 'done';
        const probability = item.fake_probability ?? 0;
        const labelText = item.label === 'fake' ? 'FAKE' : 'REAL';
        const color = category === 'suspect' ? theme.danger : theme.success;

        return (
          <Pressable
            key={index}
            style={styles.row}
            onPress={() => openDetail(index, uri)}
            disabled={!canOpen}
          >
            <SafeThumb uri={uri} style={styles.thumb} />

            <View style={styles.rowBody}>
              <Text style={styles.rowIndex}>사진 {index + 1}</Text>

              {(category === 'suspect' || category === 'normal') && (
                <>
                  <View style={styles.rowHead}>
                    <Text style={[styles.rowLabel, { color }]}>{labelText}</Text>
                    <Text style={styles.rowPercent}>{probability.toFixed(1)}%</Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View
                      style={[styles.barFill, { width: `${probability}%`, backgroundColor: color }]}
                    />
                  </View>
                  {isProvenanceVerdict(item) && (
                    <Text style={styles.rowSub}>
                      {item.verdict_basis === 'c2pa' ? 'C2PA 출처 정보' : '메타데이터'}의 AI 생성 표시로
                      판정 (막대는 모델 확률)
                    </Text>
                  )}
                </>
              )}

              {category === 'check' && item.status === 'done' && (
                <>
                  <View style={styles.rowHead}>
                    <Ionicons name="warning-outline" size={16} color={WARNING} />
                    <Text style={[styles.rowLabel, styles.warningLabel]}>얼굴을 찾지 못함</Text>
                  </View>
                  <Text style={styles.rowSub}>
                    참고: {labelText} {probability.toFixed(1)}% (사진 전체로 분석)
                  </Text>
                </>
              )}

              {category === 'check' && item.status === 'failed' && (
                <View style={styles.rowHead}>
                  <Ionicons name="warning-outline" size={16} color={WARNING} />
                  <Text style={[styles.rowLabel, styles.warningLabel]}>분석 실패</Text>
                  {uri && (
                    <Pressable
                      style={styles.retryBtn}
                      onPress={() => retry(index, uri)}
                      disabled={retrying[index]}
                    >
                      {retrying[index] ? (
                        <ActivityIndicator size="small" color={theme.accent} />
                      ) : (
                        <Text style={styles.retryText}>다시 시도</Text>
                      )}
                    </Pressable>
                  )}
                </View>
              )}

              {category === 'waiting' && (
                <View style={styles.rowHead}>
                  <ActivityIndicator size="small" color={theme.accent} />
                  <Text style={styles.rowSub}>
                    {item.status === 'processing' ? '분석 중' : '대기 중'}
                  </Text>
                </View>
              )}
            </View>

            {canOpen && <Ionicons name="chevron-forward" size={20} color={theme.subText} />}
          </Pressable>
        );
      })}

      <Pressable style={styles.subBtn} onPress={() => router.back()}>
        <Text style={styles.subBtnText}>다른 사진 분석하기</Text>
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

  summaryCard: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.border,
  },

  summaryTitle: {
    color: theme.text,
    fontSize: 24,
    fontWeight: '800',
  },

  postTitle: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
  },

  postNotice: {
    color: theme.subText,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },

  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#333B55',
    overflow: 'hidden',
    marginTop: 14,
  },

  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: theme.accent,
  },

  countRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 18,
  },

  countItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  countDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },

  countLabel: {
    color: theme.subText,
    fontSize: 14,
  },

  countValue: {
    fontSize: 18,
    fontWeight: '800',
  },

  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 18,
    marginBottom: 6,
  },

  filterChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.border,
    backgroundColor: theme.card,
  },

  filterChipActive: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },

  filterText: {
    color: theme.subText,
    fontSize: 13,
    fontWeight: '600',
  },

  filterTextActive: {
    color: theme.text,
  },

  noneText: {
    color: theme.subText,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 30,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.card,
    borderRadius: 18,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: theme.border,
  },

  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: theme.card2,
  },

  rowBody: {
    flex: 1,
  },

  rowIndex: {
    color: theme.subText,
    fontSize: 12,
    marginBottom: 4,
  },

  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  rowLabel: {
    fontSize: 18,
    fontWeight: '800',
  },

  warningLabel: {
    color: WARNING,
    fontSize: 15,
  },

  rowPercent: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },

  rowSub: {
    color: theme.subText,
    fontSize: 13,
    marginTop: 2,
  },

  barTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#333B55',
    overflow: 'hidden',
    marginTop: 8,
  },

  barFill: {
    height: '100%',
    borderRadius: 3,
  },

  retryBtn: {
    marginLeft: 'auto',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.accent,
    minWidth: 76,
    alignItems: 'center',
  },

  retryText: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '700',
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
