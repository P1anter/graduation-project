import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import theme from '../constants/theme';
import { EvidenceTag } from '../services/api';

const WARNING = '#FFB547';

// 태그 색: 가짜 쪽 근거 빨강 / 진짜 쪽 근거 초록 / 주의 주황 / 참고 파랑
export const LEVEL_COLOR: Record<EvidenceTag['level'], string> = {
  fake: theme.danger,
  real: theme.success,
  warn: WARNING,
  info: theme.accent,
};

const LEVEL_TEXT: Record<EvidenceTag['level'], string> = {
  fake: '가짜 쪽 근거',
  real: '진짜 쪽 근거',
  warn: '주의',
  info: '참고',
};

// AI 판정 근거 태그: 누르면 설명이 펼쳐짐 (서버가 실제 분석값으로 만든 태그만 표시)
export default function EvidenceTags({ tags }: { tags: EvidenceTag[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const opened = tags.find((tag) => tag.key === openKey);

  if (tags.length === 0) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>AI 판정 근거</Text>
      <Text style={styles.sub}>태그를 누르면 설명을 볼 수 있습니다.</Text>

      <View style={styles.tagRow}>
        {tags.map((tag) => {
          const color = LEVEL_COLOR[tag.level];
          const active = tag.key === openKey;

          return (
            <Pressable
              key={tag.key}
              style={[
                styles.tag,
                { borderColor: color },
                active && { backgroundColor: color },
              ]}
              onPress={() => setOpenKey(active ? null : tag.key)}
            >
              <Text style={[styles.tagText, { color: active ? theme.bg : color }]}>{tag.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {opened && (
        <View style={[styles.detail, { borderColor: LEVEL_COLOR[opened.level] }]}>
          <View style={styles.detailHead}>
            <Ionicons name="information-circle-outline" size={18} color={LEVEL_COLOR[opened.level]} />
            <Text style={[styles.detailTitle, { color: LEVEL_COLOR[opened.level] }]}>
              {opened.label} · {LEVEL_TEXT[opened.level]}
            </Text>
          </View>
          <Text style={styles.detailText}>{opened.description}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.card,
    borderRadius: 24,
    padding: 20,
    marginTop: 16,
    borderWidth: 1,
    borderColor: theme.border,
  },

  title: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '800',
  },

  sub: {
    color: theme.subText,
    fontSize: 13,
    marginTop: 4,
    marginBottom: 14,
  },

  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  tag: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },

  tagText: {
    fontSize: 13,
    fontWeight: '700',
  },

  detail: {
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: theme.card2,
  },

  detailHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },

  detailTitle: {
    fontSize: 14,
    fontWeight: '800',
  },

  detailText: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 21,
  },
});
