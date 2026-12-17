import { Pressable, StyleSheet, Text, View } from 'react-native';
import theme from '../constants/theme';
import { VideoFrame } from '../services/api';

const NO_FACE = '#6B7390';
const PENDING = '#333B55';

// 막대 색: FAKE 빨강 / REAL 초록 / 얼굴 없음 회색 / 아직 분석 전 어두운 회색
export const frameColor = (frame: VideoFrame) => {
  if (frame.status !== 'done') return PENDING;
  if (!frame.face_detected) return NO_FACE;
  return (frame.fake_probability ?? 0) >= 50 ? theme.danger : theme.success;
};

// 영상 길이 표시용 (0:20)
export const formatTime = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// 장면 시각 표시용 (12.6초): 짧은 영상에서 장면끼리 같은 시각으로 보이지 않게 소수점 한 자리
export const formatSec = (sec: number) => `${sec.toFixed(1)}초`;

type Props = {
  frames: VideoFrame[];
  duration: number;
  selectedIndex?: number;
  onSelect?: (index: number) => void;
  height?: number;
};

// 장면별 딥페이크 확률 막대그래프 (가로: 영상 시간 순서, 세로: 0~100%, 가운데 선: 판정 기준 50%)
export default function FrameChart({
  frames,
  duration,
  selectedIndex,
  onSelect,
  height = 150,
}: Props) {
  return (
    <View>
      <View style={[styles.plot, { height }]}>
        <Text style={styles.topLabel}>100%</Text>

        {/* 막대 영역: 50% 선과 막대 높이가 같은 기준을 쓰도록 한 컨테이너 안에 둠 */}
        <View style={styles.bars}>
          <View style={styles.threshold} />
          <Text style={styles.thresholdLabel}>50%</Text>
          {frames.map((frame) => {
            const done = frame.status === 'done';
            const percent = done ? frame.fake_probability ?? 0 : 0;

            return (
              <Pressable
                key={frame.index}
                style={styles.barSlot}
                onPress={() => onSelect?.(frame.index)}
                disabled={!onSelect || !done}
              >
                <View
                  style={[
                    styles.bar,
                    { height: `${Math.max(percent, 3)}%`, backgroundColor: frameColor(frame) },
                    frame.index === selectedIndex && styles.barSelected,
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.axisRow}>
        <Text style={styles.axisText}>0:00</Text>
        <Text style={styles.axisText}>{formatTime(duration)}</Text>
      </View>

      <View style={styles.legendRow}>
        <LegendItem color={theme.danger} label="FAKE" />
        <LegendItem color={theme.success} label="REAL" />
        <LegendItem color={NO_FACE} label="얼굴 없음" />
      </View>
    </View>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  plot: {
    borderBottomWidth: 1,
    borderColor: theme.border,
  },

  threshold: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '50%',
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },

  thresholdLabel: {
    position: 'absolute',
    right: 0,
    bottom: '50%',
    marginBottom: 2,
    color: theme.subText,
    fontSize: 10,
  },

  topLabel: {
    position: 'absolute',
    left: 0,
    top: -2,
    color: theme.subText,
    fontSize: 10,
  },

  bars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    marginTop: 14,
  },

  barSlot: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },

  bar: {
    width: '100%',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },

  barSelected: {
    borderWidth: 2,
    borderColor: theme.text,
  },

  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },

  axisText: {
    color: theme.subText,
    fontSize: 11,
  },

  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginTop: 8,
  },

  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },

  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  legendText: {
    color: theme.subText,
    fontSize: 12,
  },
});
