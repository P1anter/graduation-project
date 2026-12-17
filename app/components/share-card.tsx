import * as Sharing from 'expo-sharing';
import { forwardRef, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import theme from '../constants/theme';
import { EvidenceTag } from '../services/api';
import { LEVEL_COLOR } from './evidence-tags';

// 공유 카드 이미지: true 면 히트맵이 있을 때 '왼쪽 원본 반 + 오른쪽 AI 의심 영역 반'
// (결과 화면 비교 슬라이더의 처음 모습). false 로 바꾸면 이전처럼 얼굴 사진 한 장(imageUri)
const SHARE_SPLIT_IMAGE = true;

const CARD_WIDTH = 340;
const CARD_PADDING = 20;
const CARD_BORDER = 1;
const IMAGE_SIZE = CARD_WIDTH - (CARD_PADDING + CARD_BORDER) * 2; // 카드 안쪽 폭 = 이미지 한 변

export type ShareCardData = {
  kindLabel: string; // 사진 / 영상
  imageUri?: string; // 카드에 넣을 이미지
  split?: { originalUri: string; overlayUri: string }; // 원본 반 + 히트맵 반 (모델이 FAKE 일 때만 전달)
  verdict: string; // FAKE / REAL / 확인 필요
  verdictColor: string;
  probability?: number; // 0~100
  probabilityLabel: string; // 딥페이크 확률 / 모델 분석 확률
  summary?: string;
  tags?: EvidenceTag[];
};

// 공유용 결과 카드 (이미지 + 판정 + 확률 + 주요 근거 + 요약 + 참고용 안내)
export const ShareCard = forwardRef<View, { data: ShareCardData }>(({ data }, ref) => {
  const tags = (data.tags ?? []).filter((tag) => tag.level !== 'info').slice(0, 4);
  const today = new Date().toISOString().slice(0, 10);
  const split = SHARE_SPLIT_IMAGE ? data.split : undefined;

  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.logo}>DeepSight</Text>
        <Text style={styles.headerSub}>AI 딥페이크 {data.kindLabel} 분석 결과</Text>
      </View>

      {split ? (
        <>
          {/* 아래: 히트맵 전체, 위: 원본을 왼쪽 반만 보이게 잘라 겹침 (같은 크기·위치라 경계가 맞음) */}
          <View style={styles.image}>
            <Image source={{ uri: split.overlayUri }} style={styles.splitImage} />
            <View style={styles.splitLeft}>
              <Image source={{ uri: split.originalUri }} style={styles.splitImage} />
            </View>
            <View style={styles.splitLine} />
            <Text style={[styles.splitLabel, styles.splitLabelLeft]}>원본</Text>
            <Text style={[styles.splitLabel, styles.splitLabelRight]}>AI 의심 영역</Text>
          </View>
          <Text style={styles.splitHelp}>왼쪽 원본 · 오른쪽 AI가 의심한 영역 (빨강일수록 강함)</Text>
        </>
      ) : (
        !!data.imageUri && <Image source={{ uri: data.imageUri }} style={styles.image} />
      )}

      <View style={styles.verdictRow}>
        <Text style={[styles.verdict, { color: data.verdictColor }]}>{data.verdict}</Text>
        {data.probability !== undefined && (
          <View style={styles.probBox}>
            <Text style={styles.probLabel}>{data.probabilityLabel}</Text>
            <Text style={styles.prob}>{data.probability.toFixed(1)}%</Text>
          </View>
        )}
      </View>

      {tags.length > 0 && (
        <View style={styles.tagRow}>
          {tags.map((tag) => (
            <Text key={tag.key} style={[styles.tag, { color: LEVEL_COLOR[tag.level], borderColor: LEVEL_COLOR[tag.level] }]}>
              {tag.label}
            </Text>
          ))}
        </View>
      )}

      {!!data.summary && (
        <Text style={styles.summary} numberOfLines={4}>
          {data.summary}
        </Text>
      )}

      <Text style={styles.footer}>
        AI 판정은 참고용이며 오판이 있을 수 있습니다 · {today}
      </Text>
    </View>
  );
});

ShareCard.displayName = 'ShareCard';

// 결과 카드 공유: 카드를 잠깐 그려서 이미지로 캡처한 뒤 휴대폰 공유창을 띄움
// (웹은 화면 캡처·공유를 지원하지 않아 카드 미리보기만 보여줌)
export function useResultShare() {
  const ref = useRef<View>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const share = async () => {
    if (Platform.OS === 'web') {
      setVisible((prev) => !prev);
      setNotice('웹에서는 공유 대신 카드 미리보기만 보여 드립니다. 휴대폰 앱에서 공유해 주세요.');
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('이 기기에서는 공유 기능을 사용할 수 없습니다.');
      }
      setVisible(true);
      await new Promise((resolve) => setTimeout(resolve, 400)); // 카드가 그려질 시간
      if (!ref.current) throw new Error('공유할 카드를 만들지 못했습니다.');

      const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
      setVisible(false);
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'DeepSight 분석 결과 공유',
        UTI: 'public.png',
      });
    } catch (error) {
      console.log(error);
      setNotice(error instanceof Error ? error.message : '공유 중 오류가 발생했습니다.');
    } finally {
      setVisible(false);
      setBusy(false);
    }
  };

  return { ref, visible, busy, notice, share };
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'center',
    width: CARD_WIDTH,
    backgroundColor: theme.bg,
    borderRadius: 24,
    padding: CARD_PADDING,
    borderWidth: CARD_BORDER,
    borderColor: theme.border,
    marginTop: 16,
  },

  header: {
    marginBottom: 14,
  },

  logo: {
    color: theme.text,
    fontSize: 22,
    fontWeight: '900',
  },

  headerSub: {
    color: theme.subText,
    fontSize: 12,
    marginTop: 2,
  },

  image: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    borderRadius: 18,
    backgroundColor: theme.card,
    overflow: 'hidden',
  },

  splitImage: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
  },

  splitLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: IMAGE_SIZE / 2,
    height: IMAGE_SIZE,
    overflow: 'hidden',
  },

  splitLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: IMAGE_SIZE / 2 - 1,
    width: 2,
    backgroundColor: theme.text,
  },

  splitLabel: {
    position: 'absolute',
    top: 10,
    color: theme.text,
    fontSize: 11,
    fontWeight: '800',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },

  splitLabelLeft: {
    left: 10,
  },

  splitLabelRight: {
    right: 10,
    color: theme.danger,
  },

  splitHelp: {
    color: theme.subText,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 6,
  },

  verdictRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 14,
  },

  verdict: {
    fontSize: 34,
    fontWeight: '900',
  },

  probBox: {
    alignItems: 'flex-end',
  },

  probLabel: {
    color: theme.subText,
    fontSize: 11,
  },

  prob: {
    color: theme.text,
    fontSize: 24,
    fontWeight: '800',
  },

  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },

  tag: {
    fontSize: 11,
    fontWeight: '700',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 999,
    borderWidth: 1,
    overflow: 'hidden',
  },

  summary: {
    color: theme.subText,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 12,
  },

  footer: {
    color: '#6B7390',
    fontSize: 11,
    marginTop: 14,
  },
});
