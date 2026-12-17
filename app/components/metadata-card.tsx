import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import theme from '../constants/theme';
import { MediaMetadata, SourceInfo } from '../services/api';

const WARNING = '#FFB547';

const formatSize = (bytes?: number) =>
  bytes ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : '확인할 수 없음';

const formatTime = (iso?: string | null) => (iso ? iso.replace('T', ' ').slice(0, 19) : '확인할 수 없음');

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

// 메타데이터 카드: C2PA 출처 정보(AI 생성 표시) + 파일·촬영 정보 + 링크 출처
export default function MetadataCard({
  metadata,
  source,
}: {
  metadata?: MediaMetadata;
  source?: SourceInfo;
}) {
  if (!metadata) return null;

  const c2pa = metadata.c2pa ?? { found: false };
  const marks = metadata.ai_marks ?? { found: false };
  const exif = metadata.exif ?? {};
  const camera = [exif.make, exif.model].filter(Boolean).join(' ');
  const aiMarked = c2pa.ai_generated || c2pa.ai_edited;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>메타데이터 검사</Text>
      <Text style={styles.sub}>파일에 들어 있는 출처 정보(C2PA)·AI 생성 표시와 촬영 정보입니다.</Text>

      {/* C2PA 출처 정보 */}
      <View
        style={[
          styles.c2paBox,
          aiMarked ? styles.c2paAi : c2pa.found ? styles.c2paInfo : styles.c2paNone,
        ]}
      >
        <View style={styles.c2paHead}>
          <Ionicons
            name={aiMarked ? 'alert-circle' : c2pa.found ? 'shield-checkmark-outline' : 'help-circle-outline'}
            size={20}
            color={aiMarked ? theme.danger : c2pa.found ? theme.accent : theme.subText}
          />
          <Text
            style={[
              styles.c2paTitle,
              { color: aiMarked ? theme.danger : c2pa.found ? theme.accent : theme.subText },
            ]}
          >
            {c2pa.found ? `C2PA: ${c2pa.source_label}` : 'C2PA 출처 정보 없음'}
          </Text>
        </View>

        {c2pa.found ? (
          <>
            <Text style={styles.c2paText}>만든 도구: {c2pa.generator ?? '확인할 수 없음'}</Text>
            {!!c2pa.vendor && <Text style={styles.c2paText}>회사: {c2pa.vendor}</Text>}
            <Text style={styles.c2paText}>서명: {c2pa.issuer ?? '확인할 수 없음'}</Text>
            <Text style={styles.c2paText}>서명 시각: {formatTime(c2pa.signed_at)}</Text>
            <Text style={styles.c2paText}>
              서명 검증: {c2pa.signature_valid ? '통과 (파일이 서명 후 바뀌지 않음)' : '실패 또는 확인 불가'}
            </Text>
          </>
        ) : (
          <Text style={styles.c2paText}>
            출처 정보가 없다고 실제 사진이라는 뜻은 아닙니다. 캡처·메신저 전송·편집을 거치면 출처 정보가
            사라집니다. 일부 AI(예: Gemini)가 넣는 눈에 보이지 않는 워터마크(SynthID)는 이 앱에서 확인할 수
            없습니다.
          </Text>
        )}
      </View>

      {/* 서명 없는 AI 생성 표시 (XMP·PNG 생성 설정·EXIF) */}
      {marks.found && (
        <View style={[styles.c2paBox, styles.c2paAi]}>
          <View style={styles.c2paHead}>
            <Ionicons name="alert-circle" size={20} color={theme.danger} />
            <Text style={[styles.c2paTitle, { color: theme.danger }]}>
              AI {marks.ai_generated ? '생성' : '편집'} 표시 (메타데이터): {marks.source_label}
            </Text>
          </View>
          <Text style={styles.c2paText}>기록 위치: {marks.where ?? '확인할 수 없음'}</Text>
          <Text style={styles.c2paText}>도구: {marks.generator ?? '확인할 수 없음'}</Text>
          {!!marks.vendor && <Text style={styles.c2paText}>회사: {marks.vendor}</Text>}
          <Text style={styles.c2paText}>
            서명이 없는 정보라 지우거나 바꿀 수 있지만, AI 도구가 스스로 넣는 표시라 실제 사진에 있는 경우는
            드뭅니다.
          </Text>
        </View>
      )}

      {/* 파일·촬영 정보 */}
      <Row label="파일 형식" value={metadata.format ?? '확인할 수 없음'} />
      <Row
        label="해상도"
        value={metadata.width && metadata.height ? `${metadata.width} × ${metadata.height}` : '확인할 수 없음'}
      />
      <Row label="파일 크기" value={formatSize(metadata.file_size)} />
      <Row label="촬영 기기" value={camera || '확인할 수 없음'} />
      <Row label="촬영 일시" value={exif.datetime_original ?? exif.datetime ?? '확인할 수 없음'} />
      {!!exif.software && <Row label="소프트웨어" value={exif.software} />}
      {source?.type === 'url' && (
        <Row label="링크" value={source.page_title || source.media_url || source.url || ''} />
      )}

      <Text style={styles.note}>
        <Ionicons name="information-circle-outline" size={13} color={WARNING} /> 메타데이터는 쉽게 수정·삭제할 수
        있어 참고용입니다. 단, C2PA 는 서명이 있어 바뀌면 검증에 실패합니다.
      </Text>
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

  c2paBox: {
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    marginBottom: 10,
  },

  c2paAi: {
    borderColor: 'rgba(255,77,109,0.5)',
    backgroundColor: 'rgba(255,77,109,0.1)',
  },

  c2paInfo: {
    borderColor: 'rgba(0,212,255,0.4)',
    backgroundColor: 'rgba(0,212,255,0.08)',
  },

  c2paNone: {
    borderColor: theme.border,
    backgroundColor: theme.card2,
  },

  c2paHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },

  c2paTitle: {
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },

  c2paText: {
    color: theme.text,
    fontSize: 13,
    lineHeight: 20,
  },

  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },

  rowLabel: {
    color: theme.subText,
    fontSize: 13,
  },

  rowValue: {
    flex: 1,
    color: theme.text,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'right',
  },

  note: {
    color: WARNING,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },
});
